import { existsSync, readFileSync } from 'node:fs';

import { THEME_INIT_SCRIPT } from '@chipin/tokens/theme-init';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';
import { beforeAll, describe, expect, test } from 'vitest';

import { checkPage } from '../../../integrations/seoGuard';
import { localizedPath, SUPPORTED_LOCALES, type SupportedLocale } from '../../i18n/locales';
import { interpolate, messages } from '../../i18n/ui';
import { resolveAppOrigin } from '../../lib/appOrigin';
import { ICONS } from '../../lib/icons';
import { STAT_FIELDS } from '../../lib/landingStats';

import HomePage from './HomePage.astro';

// Spec 04 §3.4, §3.6, §4.4 and #217 (design canvas v19 / prototype v2): the rendered home page
// (Astro Container API, no build). It has the approved blocks in order, every text of landing.json
// and shared.json, one H1, self-hosted images with their sizes, the app's own nav glyphs in the
// device mock, buttons to the app sign-in, the theme-init script first and the statistics hidden
// until the script has data. The site build and seoGuard run in CI.
type Node = DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.Document;
type Element = DefaultTreeAdapterTypes.Element;

const REPO = new URL('../../../../../', import.meta.url);
const PUBLIC = new URL('apps/site/public/', REPO);

const isElement = (node: Node): node is Element => 'tagName' in node;

const elements = (node: Node): Element[] => {
    const children = 'childNodes' in node ? node.childNodes : [];
    const self = isElement(node) ? [node] : [];

    return [...self, ...children.flatMap(child => elements(child))];
};

const attr = (element: Element, name: string): string | undefined =>
    element.attrs.find(attribute => attribute.name === name)?.value;

const hasClass = (element: Element, name: string): boolean =>
    (attr(element, 'class') ?? '').split(/\s+/).includes(name);

const hasAttr = (element: Element, name: string): boolean =>
    element.attrs.some(attribute => attribute.name === name);

const text = (node: Node): string =>
    'value' in node && node.nodeName === '#text'
        ? node.value
        : ('childNodes' in node ? node.childNodes : []).map(text).join('');

/** Whitespace (the no-break spaces of the amounts too) folded to one space, trimmed. */
const normalize = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Every text node and attribute value of the page: what a reader or a screen reader gets. */
const visibleStrings = (document: Node): string[] => {
    const strings: string[] = [];
    const visit = (node: Node) => {
        if (node.nodeName === '#text' && 'value' in node) {
            strings.push(node.value);
        }
        if (isElement(node)) {
            strings.push(...node.attrs.map(attribute => attribute.value));
            if (node.tagName === 'script') {
                return;
            }
        }
        for (const child of 'childNodes' in node ? node.childNodes : []) {
            visit(child);
        }
    };

    visit(document);
    return strings;
};

const leaves = (value: unknown): string[] =>
    typeof value === 'object' && value !== null
        ? Object.values(value).flatMap(leaves)
        : [String(value)];

// #499 and #217: no "free forever" pricing claim anywhere on the page ("Free" stays).
const FOREVER =
    /forever|for life|lifetime|always free|permanently free|completely free|навсегда|всегда бесплатн|бесплатно всегда/i;

// The origin the page was rendered with (the test env's PUBLIC_APP_ORIGIN, the prod app without it).
const APP_ORIGIN = resolveAppOrigin({
    value: import.meta.env.PUBLIC_APP_ORIGIN,
    onVercel: false,
});

const pages = new Map<SupportedLocale, string>();

beforeAll(async () => {
    const container = await AstroContainer.create();

    for (const locale of SUPPORTED_LOCALES) {
        pages.set(locale, await container.renderToString(HomePage, { props: { locale } }));
    }
});

const page = (locale: SupportedLocale) => {
    const html = pages.get(locale) ?? '';

    return { html, document: parse(html) };
};

const isLucideIcon = (value: unknown): value is { __iconData: { node: [string, object][] } } =>
    typeof value === 'object' &&
    value !== null &&
    '__iconData' in value &&
    typeof value.__iconData === 'object' &&
    value.__iconData !== null &&
    'node' in value.__iconData &&
    Array.isArray(value.__iconData.node);

/** A lucide icon of the app's lucide-react as the SVG markup icons.ts keeps. */
const lucideMarkup = async (file: string): Promise<string> => {
    const module: unknown = await import(
        new URL(`node_modules/lucide-react/dist/esm/icons/${file}.mjs`, REPO).href
    );

    if (!isLucideIcon(module)) {
        throw new Error(`lucide-react has no icon ${file}`);
    }
    return module.__iconData.node
        .map(([tag, attributes]) => {
            const pairs = Object.entries(attributes)
                .filter(([name]) => name !== 'key')
                .map(([name, value]) => `${name}="${String(value)}"`);

            return `<${tag} ${pairs.join(' ')} />`;
        })
        .join('');
};

describe.each(SUPPORTED_LOCALES)('%s home page', locale => {
    const { meta, landing, shared } = messages(locale);

    test('has the home title and description', () => {
        const { document } = page(locale);
        const all = elements(document);

        expect(text(all.find(element => element.tagName === 'title') ?? document)).toBe(
            meta.home.title,
        );
        expect(
            all
                .filter(
                    element =>
                        element.tagName === 'meta' && attr(element, 'name') === 'description',
                )
                .map(element => attr(element, 'content')),
        ).toEqual([meta.home.description]);
    });

    test('#217 renders the approved blocks in order, then the footer', () => {
        const blocks = elements(page(locale).document).flatMap(element => {
            if (element.tagName === 'footer') {
                return ['footer'];
            }
            const block = attr(element, 'data-block');

            return block === undefined ? [] : [block];
        });

        expect(blocks).toEqual([
            'hero',
            'toasts',
            'stats',
            'before-after',
            'features',
            'coins',
            'footer',
        ]);
    });

    test('#217 has one H1, the hero title, and a heading for every section', () => {
        const all = elements(page(locale).document);
        const h1 = all.filter(element => element.tagName === 'h1');

        expect(h1.map(element => normalize(text(element)))).toEqual([landing.hero.title]);
        for (const section of all.filter(element => element.tagName === 'section')) {
            const heading = attr(section, 'aria-labelledby');

            expect(heading && all.some(element => attr(element, 'id') === heading)).toBe(true);
        }
    });

    test('renders every landing.json and shared.json text', () => {
        // Whole text nodes and attribute values: a text must not only be part of another.
        const strings = new Set(visibleStrings(page(locale).document).map(normalize));
        const year = new Date().getFullYear();
        const expected = [
            ...leaves(landing),
            ...leaves(shared).filter(value => value !== shared.footer.copyright),
            interpolate(shared.footer.copyright, { year }),
        ].map(normalize);
        const missing = expected.filter(value => !strings.has(value));

        expect(expected.length).toBeGreaterThan(150);
        expect(missing).toEqual([]);
    });

    test('#217 makes no "free forever" claim', () => {
        const strings = visibleStrings(page(locale).document);

        expect(strings.filter(value => FOREVER.test(value))).toEqual([]);
    });

    test('#1068 "Get started" in the hero and the coins block opens the app sign-in in the page language', () => {
        const signIn = `${APP_ORIGIN}/login?locale=${locale}`;
        const links = elements(page(locale).document).filter(
            element => element.tagName === 'a' && attr(element, 'href') === signIn,
        );

        expect(links.map(link => normalize(text(link)))).toEqual([
            landing.hero.cta,
            landing.hero.cta,
        ]);
    });

    test('#1068 the hero: value-line H1, the English tagline with lang="en", the lead and what happens next', () => {
        const hero = elements(page(locale).document).find(
            element => attr(element, 'data-block') === 'hero',
        );
        expect(hero).toBeTruthy();
        const heroElements = hero ? elements(hero) : [];
        const tagline = heroElements.find(
            element => normalize(text(element)) === 'Chip in, win-win',
        );

        expect(landing.hero.tagline).toBe('Chip in, win-win');
        expect(tagline && attr(tagline, 'lang')).toBe('en');
        const texts = heroElements
            .filter(element => element.tagName === 'p' || element.tagName === 'h1')
            .map(element => normalize(text(element)));
        expect(texts).toEqual(
            expect.arrayContaining([landing.hero.title, landing.hero.lead, landing.hero.next]),
        );
    });

    test('#1085 the footer Lockup B: "win-win" without a dot, under the "p"; the header logo has no tagline', () => {
        const all = elements(page(locale).document);
        const footer = all.find(element => element.tagName === 'footer');
        const header = all.find(element => element.tagName === 'header');
        expect(footer).toBeTruthy();
        expect(header).toBeTruthy();
        const lockups = (footer ? elements(footer) : []).filter(element =>
            hasClass(element, 'lg-lockup'),
        );
        expect(lockups).toHaveLength(1);
        const lockup = lockups[0] ? elements(lockups[0]) : [];
        expect(
            lockup
                .filter(element => hasClass(element, 'lg-tagline'))
                .map(element => text(element).trim()),
        ).toEqual(['win-win']);
        expect(lockup.filter(element => hasClass(element, 'lg-p')).map(text)).toEqual(['p']);
        const headerLogo = (header ? elements(header) : []).filter(
            element => hasClass(element, 'lg') || hasClass(element, 'lg-lockup'),
        );
        expect(headerLogo.length).toBeGreaterThan(0);
        expect(headerLogo.filter(element => hasClass(element, 'lg-lockup'))).toEqual([]);
        expect(
            (header ? elements(header) : []).filter(element => hasClass(element, 'lg-tagline')),
        ).toEqual([]);
    });

    test('the header "Open ChipIn" opens the app sign-in', () => {
        const links = elements(page(locale).document).filter(
            element => element.tagName === 'a' && attr(element, 'href') === `${APP_ORIGIN}/login`,
        );

        expect(links.map(link => normalize(text(link)))).toEqual([meta.header.openApp]);
    });

    test('links only to the app, the site pages, its sections and Telegram', () => {
        const { document } = page(locale);
        const ids = new Set(elements(document).map(element => attr(element, 'id')));
        const hrefs = elements(document)
            .filter(element => element.tagName === 'a')
            .map(element => attr(element, 'href') ?? '');
        const home = localizedPath(locale, '');
        const sitePages = new Set(
            SUPPORTED_LOCALES.flatMap(target =>
                ['', 'privacy', 'terms'].map(slug => localizedPath(target, slug)),
            ),
        );
        const unexpected = hrefs.filter(href => {
            if (href.startsWith('#')) {
                return !ids.has(href.slice(1));
            }
            if (href.startsWith(`${home}#`)) {
                return !ids.has(href.slice(home.length + 1));
            }
            return (
                !sitePages.has(href) &&
                !href.startsWith(`${APP_ORIGIN}/login`) &&
                href !== 'https://t.me/chipin_one'
            );
        });

        expect(unexpected).toEqual([]);
    });

    test('the header anchors lead to the sections', () => {
        const { document, html } = page(locale);
        const ids = new Set(elements(document).map(element => attr(element, 'id')));

        for (const anchor of ['why', 'uses', 'features']) {
            expect(ids.has(anchor)).toBe(true);
            expect(html).toContain(`href="#${anchor}"`);
        }
    });

    test('the language buttons control their dropdown and the sheet, which lists every home', () => {
        const all = elements(page(locale).document);
        const ids = new Set(all.map(element => attr(element, 'id')));
        const toggles = all.filter(element => hasAttr(element, 'data-lang-toggle'));

        expect(toggles).toHaveLength(2);
        for (const toggle of toggles) {
            expect(attr(toggle, 'aria-expanded')).toBe('false');
            expect(attr(toggle, 'aria-haspopup')).toBeUndefined();
            const controls = (attr(toggle, 'aria-controls') ?? '').split(' ');

            expect(controls).toContain('lang-sheet');
            expect(controls.every(id => ids.has(id))).toBe(true);
        }
        const sheet = all.find(element => attr(element, 'id') === 'lang-sheet');

        expect(sheet?.tagName).toBe('dialog');
        expect(
            elements(sheet ?? page(locale).document)
                .filter(element => element.tagName === 'a')
                .map(element => [attr(element, 'href'), attr(element, 'aria-current')]),
        ).toEqual(
            SUPPORTED_LOCALES.map(target => [
                localizedPath(target, ''),
                target === locale ? 'page' : undefined,
            ]),
        );
    });

    test('#217 images are self-hosted files with their width and height', () => {
        const images = elements(page(locale).document).filter(element => element.tagName === 'img');

        expect(images.length).toBeGreaterThan(10);
        for (const image of images) {
            const sources = [
                attr(image, 'src') ?? '',
                ...(attr(image, 'srcset') ?? '')
                    .split(',')
                    .map(candidate => candidate.trim().split(/\s+/)[0] ?? '')
                    .filter(Boolean),
            ];

            expect(Number(attr(image, 'width'))).toBeGreaterThan(0);
            expect(Number(attr(image, 'height'))).toBeGreaterThan(0);
            for (const source of sources) {
                expect(source).toMatch(/^\/landing\/[\w-]+\.webp$/);
                expect(existsSync(new URL(source.slice(1), PUBLIC))).toBe(true);
            }
        }
        // The hero photo has a text alternative; the avatars are decorative next to the names.
        const alts = new Set(images.map(image => attr(image, 'alt')));

        expect(alts).toEqual(new Set([landing.hero.photoAlt, '']));
    });

    test('#217 the device mock is a picture: inert, with a text alternative, no controls', () => {
        const all = elements(page(locale).document);
        const frame = all.find(element => attr(element, 'aria-label') === landing.hero.sceneAlt);

        expect(frame && attr(frame, 'role')).toBe('img');
        const device = elements(frame ?? page(locale).document);

        expect(device.some(element => hasAttr(element, 'inert'))).toBe(true);
        expect(device.filter(element => ['a', 'button'].includes(element.tagName))).toEqual([]);
    });

    test('#217 the device nav has the glyphs of the app nav-bars/constants.ts', async () => {
        const constants = readFileSync(
            new URL('apps/app/src/components/nav-bars/constants.ts', REPO),
            'utf8',
        );
        // `Icon: ChartPieIcon` → `chart-pie` (lucide file) and `chartPie` (icons.ts key).
        const appIcons = [...constants.matchAll(/\bIcon: (\w+)Icon,/g)].map(
            match => match[1] ?? '',
        );
        const files = appIcons.map(name => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase());
        const keys = appIcons.map(name => name.charAt(0).toLowerCase() + name.slice(1));
        const nav = elements(page(locale).document).find(element =>
            hasAttr(element, 'data-device-nav'),
        );
        const shown = elements(nav ?? page(locale).document)
            .filter(element => element.tagName === 'svg')
            .map(element => attr(element, 'data-icon'));
        const markup = Object.entries(ICONS);

        expect(appIcons).toHaveLength(4);
        expect(shown).toEqual(keys);
        for (const [index, key] of keys.entries()) {
            expect([key, markup.find(([name]) => name === key)?.[1]]).toEqual([
                key,
                await lucideMarkup(files[index] ?? ''),
            ]);
        }
    });

    test('the statistics are hidden until their script has data; the two facts are not', () => {
        const all = elements(page(locale).document);
        const block = all.filter(element => hasAttr(element, 'data-landing-stats'));

        expect(block).toHaveLength(1);
        expect(block[0] && hasAttr(block[0], 'hidden')).toBe(true);
        expect(
            elements(block[0] ?? page(locale).document).flatMap(element => {
                const field = attr(element, 'data-stat');

                return field === undefined ? [] : [field];
            }),
        ).toEqual([...STAT_FIELDS]);
        const pills = all.filter(element => attr(element, 'class') === 'st-pill');

        expect(pills.map(pill => normalize(text(pill)))).toEqual([
            normalize(`${landing.stats.currenciesValue} ${landing.stats.currencies}`),
            normalize(`${landing.stats.freeValue} ${landing.stats.free}`),
        ]);
    });

    test('theme-init is the first script of <head>, before any stylesheet', () => {
        const head = elements(page(locale).document).find(element => element.tagName === 'head');
        const children = (head?.childNodes ?? []).filter(isElement);
        const firstScript = children.findIndex(element => element.tagName === 'script');
        const firstStylesheet = children.findIndex(
            element => element.tagName === 'link' && attr(element, 'rel') === 'stylesheet',
        );

        expect(firstScript).toBeGreaterThanOrEqual(0);
        expect(text(children[firstScript] ?? page(locale).document)).toBe(THEME_INIT_SCRIPT);
        expect(firstStylesheet === -1 || firstStylesheet > firstScript).toBe(true);
    });

    // §3.6: no redirect of a signed-in visitor, no app localStorage (only the theme key of 05-3).
    test('neither redirects nor reads app session state', () => {
        const { html, document } = page(locale);

        expect(html.replace(THEME_INIT_SCRIPT, '')).not.toMatch(
            /localStorage|sessionStorage|Chipin_|location\.(?:assign|replace|href\s*=)/,
        );
        expect(
            elements(document).some(
                element =>
                    element.tagName === 'meta' &&
                    attr(element, 'http-equiv')?.toLowerCase() === 'refresh',
            ),
        ).toBe(false);
    });

    test('passes the seoGuard page rules (no inline style or handler, no token-like text)', () => {
        const problems = checkPage({
            file: `${locale}/index.html`,
            html: page(locale).html,
            // Scripts are not built here; the JS budget is checked by seoGuard in the site build.
            script: () => ({ size: 0, imports: [] }),
        });

        expect(problems).toEqual([]);
    });
});

// #1085: the short logo keeps the brand-LogoSheet gap; only Lockup B (with the tagline) brings the
// mark to 0.03 x the wordmark size (brand-Lockup).
describe('#1085 logo gaps in chrome.css', () => {
    const CHROME = readFileSync(new URL('apps/site/src/styles/chrome.css', REPO), 'utf8');
    const rule = (selector: string): string =>
        new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')} \\{([^}]*)\\}`).exec(CHROME)?.[1] ??
        '';

    test('.lg keeps gap 0.26 x the wordmark size', () => {
        expect(rule('.lg')).toContain('gap: calc(var(--_ws) * 0.26);');
    });

    test('.lg-lockup has gap 0.03 x the wordmark size', () => {
        expect(rule('.lg-lockup')).toContain('gap: calc(var(--_ws) * 0.03);');
    });
});
