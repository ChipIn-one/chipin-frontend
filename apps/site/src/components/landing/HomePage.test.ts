import { existsSync, readFileSync } from 'node:fs';

import { THEME_INIT_SCRIPT } from '@chipin/tokens/theme-init';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';
import { beforeAll, describe, expect, test } from 'vitest';

import { checkPage } from '../../../integrations/seoGuard';
import { localizedPath, SUPPORTED_LOCALES, type SupportedLocale } from '../../i18n/locales';
import { interpolate, messages } from '../../i18n/ui';
import { resolveAppOrigin } from '../../lib/appOrigin';
import { COMPARISON_CHECKED, comparisonRows, formatCheckedDate } from '../../lib/comparison';
import { ICONS } from '../../lib/icons';
import { STAT_FIELDS } from '../../lib/landingStats';
import { CONTACT_EMAILS } from '../../lib/siteLinks';
import { COMPARE_SLUG, USE_CASES_SLUG } from '../../lib/sitePages';
import { formatAmount, formatMoney, isHomeUseCase, USE_CASES } from '../../lib/useCaseScreens';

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

const isElement = (node: Node | DefaultTreeAdapterTypes.ParentNode): node is Element =>
    'tagName' in node;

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

// The home page shows the first four situations; the team lunches are only on the use cases page.
const HOME_USE_CASES = USE_CASES.flatMap(({ id, ...useCase }) =>
    isHomeUseCase(id) ? [{ id, ...useCase }] : [],
);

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

// SITE-003: no wording that ranks one product above another, no ratings.
const RANKING =
    /\b(?:better|best|worse|worst|winner|rating|ratings|stars?|top)\b|#1|★|лучш|хуже|худш|рейтинг|звёзд|победител/iu;

// SITE-001: recurring payments and payment requests are not released, so not claimed.
const UNRELEASED = /recurring|repeats?\b|\brequests?\b|регулярн|повтор|запрос/iu;

describe.each(SUPPORTED_LOCALES)('%s home page', locale => {
    const { meta, landing, shared, compare } = messages(locale);

    const section = (id: string): Element => {
        const found = elements(page(locale).document).find(
            element => element.tagName === 'section' && attr(element, 'id') === id,
        );

        if (!found) {
            throw new Error(`no section #${id}`);
        }
        return found;
    };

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

    test('SITE-010 #217 renders the approved blocks in order, then the footer', () => {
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
            'uses',
            'how',
            'compare',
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
        // Texts with `{{placeholders}}` are filled in on the page; the SITE-011 test checks those.
        const expected = [
            ...leaves(landing).filter(value => !value.includes('{{')),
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

    test('links only to the app, the site pages, its sections, Telegram and the public addresses', () => {
        const { document } = page(locale);
        const ids = new Set(elements(document).map(element => attr(element, 'id')));
        const hrefs = elements(document)
            .filter(element => element.tagName === 'a')
            .map(element => attr(element, 'href') ?? '');
        const home = localizedPath(locale, '');
        const sitePages = new Set(
            SUPPORTED_LOCALES.flatMap(target =>
                ['', USE_CASES_SLUG, COMPARE_SLUG, 'privacy', 'terms'].map(slug =>
                    localizedPath(target, slug),
                ),
            ),
        );
        const useCasesPage = localizedPath(locale, USE_CASES_SLUG);
        const useCaseIds = new Set<string>(USE_CASES.map(({ id }) => id));
        const mailto = new Set(Object.values(CONTACT_EMAILS).map(email => `mailto:${email}`));
        const unexpected = hrefs.filter(href => {
            if (href.startsWith('#')) {
                return !ids.has(href.slice(1));
            }
            if (href.startsWith(`${home}#`)) {
                return !ids.has(href.slice(home.length + 1));
            }
            if (href.startsWith(`${useCasesPage}#`)) {
                return !useCaseIds.has(href.slice(useCasesPage.length + 1));
            }
            return (
                !sitePages.has(href) &&
                !href.startsWith(`${APP_ORIGIN}/login`) &&
                href !== 'https://t.me/chipin_one' &&
                !mailto.has(href)
            );
        });

        expect(unexpected).toEqual([]);
    });

    test('the header anchors lead to the sections', () => {
        const { document, html } = page(locale);
        const ids = new Set(elements(document).map(element => attr(element, 'id')));

        for (const anchor of ['uses', 'how', 'compare']) {
            expect(ids.has(anchor)).toBe(true);
            expect(html).toContain(`href="#${anchor}"`);
        }
        // SITE-010: the "Why ChipIn" and "Features" sections are gone, and every link to them.
        for (const removed of ['why', 'features']) {
            expect(ids.has(removed)).toBe(false);
            expect(html).not.toContain(`#${removed}"`);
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
        // The hero and situation photos have a text alternative; the avatars are decorative next to
        // the names.
        const alts = new Set(images.map(image => attr(image, 'alt')));

        expect(alts).toEqual(
            new Set([
                landing.hero.photoAlt,
                '',
                ...HOME_USE_CASES.map(({ id }) => landing.uses.rows[id].photoAlt),
            ]),
        );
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

    test('SITE-011 four situations: who, the problem, the ChipIn answer, two facts, a photo and a screen that adds up', () => {
        const uses = elements(section('uses'));
        const rows = uses.filter(element => hasClass(element, 'p-row'));

        expect(uses.filter(element => element.tagName === 'h2')).toHaveLength(1);
        expect(rows.map(row => attr(row, 'id'))).toEqual([
            'trips',
            'flatmates',
            'couples',
            'events',
        ]);
        for (const [index, row] of rows.entries()) {
            const useCase = HOME_USE_CASES[index];

            expect(useCase).toBeTruthy();
            if (!useCase) {
                continue;
            }
            const copy = landing.uses.rows[useCase.id];
            const { screen } = useCase;
            const money = (cents: number) => formatMoney(cents, screen.currency, locale);
            const all = elements(row);
            const textOf = (name: string) =>
                all
                    .filter(element => hasClass(element, name))
                    .map(element => normalize(text(element)));

            expect(
                all
                    .filter(element => element.tagName === 'h3')
                    .map(element => normalize(text(element))),
            ).toEqual([copy.who]);
            expect(textOf('p-pain')).toEqual([normalize(`${landing.uses.problem}${copy.problem}`)]);
            expect(textOf('p-sol')).toEqual([
                normalize(`${landing.uses.solution}${copy.solution}`),
            ]);
            expect(
                all
                    .filter(element => element.tagName === 'li' && element !== row)
                    .map(element => normalize(text(element))),
            ).toEqual([copy.chip1, copy.chip2]);
            // SITE-020: "More about …" leads to the situation's anchor on the use cases page.
            expect(
                all
                    .filter(element => hasClass(element, 'p-more'))
                    .map(link => [normalize(text(link)), attr(link, 'href')]),
            ).toEqual([
                [
                    landing.uses.more[useCase.id],
                    `${localizedPath(locale, USE_CASES_SLUG)}#${useCase.id}`,
                ],
            ]);

            const photos = all.filter(element => hasClass(element, 'p-photo'));

            expect(photos.map(photo => attr(photo, 'alt'))).toEqual([copy.photoAlt]);
            expect(copy.photoAlt.trim()).not.toBe('');
            expect(photos.map(photo => [attr(photo, 'loading'), attr(photo, 'decoding')])).toEqual([
                ['lazy', 'async'],
            ]);

            const shot = all.find(element => attr(element, 'aria-label') === copy.alt);

            expect(shot && attr(shot, 'role')).toBe('img');
            const device = elements(shot ?? row);

            expect(device.some(element => hasAttr(element, 'inert'))).toBe(true);
            expect(device.filter(element => ['a', 'button'].includes(element.tagName))).toEqual([]);
            // The numbers on the screen and in its text alternative are the data's, which adds up
            // (lib/useCaseScreens.test.ts).
            const net = money(screen.net);

            expect(copy.alt).toContain(net);
            expect(
                device
                    .filter(element => hasClass(element, 'dv-hero'))
                    .map(element => text(element)),
            ).toEqual([`+${net}`]);
            const debtors = device.find(element => hasClass(element, 'k-avlist'));
            const spent = normalize(
                interpolate(landing.device.spentTotal, { amount: money(screen.spent) }),
            );

            expect(
                elements(debtors ?? row)
                    .filter(element => hasClass(element, 'k-amt'))
                    .map(element => text(element)),
            ).toEqual(screen.debtors.map(debtor => money(debtor.owes)));
            expect(device.some(element => normalize(text(element)) === spent)).toBe(true);
            // One debtor and one expense line as they read on the screen.
            const [debtor] = screen.debtors;
            const [expense] = screen.expenses;
            const metas = device
                .filter(element => hasClass(element, 'k-meta'))
                .map(element => text(element));

            expect(debtor && expense).toBeTruthy();
            expect(metas).toContain(
                interpolate(landing.device.shareMeta, {
                    share: formatAmount(debtor?.share ?? 0, locale),
                    paid: formatAmount(debtor?.paid ?? 0, locale),
                }),
            );
            expect(metas).toContain(
                interpolate(landing.device.youPaid, { amount: money(expense?.total ?? 0) }),
            );
        }
    });

    test('SITE-012 on phones the situations are a focusable row; the slider controls wait for the script', () => {
        const all = elements(section('uses'));
        const list = all.find(element => hasAttr(element, 'data-slider-list'));

        expect(list?.tagName).toBe('ol');
        expect(list && [attr(list, 'tabindex'), attr(list, 'aria-label')]).toEqual([
            '0',
            landing.uses.label,
        ]);
        // Without JavaScript every situation is in the list and the buttons stay hidden.
        expect(
            (list?.childNodes ?? []).filter(
                (child): child is Element => isElement(child) && child.tagName === 'li',
            ),
        ).toHaveLength(4);
        const controls = all.find(element => hasAttr(element, 'data-slider-controls'));
        const listId = list && attr(list, 'id');

        expect(listId).toBe('pain-list');
        expect(controls && hasAttr(controls, 'hidden')).toBe(true);
        expect(
            all
                .filter(element => element.tagName === 'button')
                .map(button => [
                    attr(button, 'type'),
                    attr(button, 'aria-label'),
                    attr(button, 'aria-controls'),
                ]),
        ).toEqual([
            ['button', landing.uses.prev, listId],
            ['button', landing.uses.next, listId],
        ]);
        const status = all.filter(element => attr(element, 'aria-live') === 'polite');

        expect(status.map(element => normalize(text(element)))).toEqual([
            interpolate(landing.uses.position, { current: 1, total: 4 }),
        ]);
        expect(status.map(element => attr(element, 'data-template'))).toEqual([
            landing.uses.position,
        ]);
        expect(all.filter(element => hasAttr(element, 'data-slider-dot'))).toHaveLength(4);
    });

    test('SITE-013 the short comparison: five rows for ChipIn, Splitwise and Tricount, cards on phones, one sources line with the date', () => {
        const all = elements(section('compare'));
        const tables = all.filter(element => element.tagName === 'table');

        expect(tables).toHaveLength(1);
        const table = elements(tables[0] ?? section('compare'));

        expect(
            table.filter(element => element.tagName === 'caption').map(element => text(element)),
        ).toEqual([compare.caption]);
        expect(
            table
                .filter(element => element.tagName === 'th' && attr(element, 'scope') === 'col')
                .map(element => normalize(text(element))),
        ).toEqual([compare.feature, 'ChipIn', 'Splitwise', 'Tricount']);
        const keys = comparisonRows(true);

        expect(keys).toEqual(['price', 'ads', 'platforms', 'currencies', 'settling']);
        const body = table
            .filter(element => element.tagName === 'tr' && hasAttr(element, 'data-row'))
            .map(row =>
                row.childNodes
                    .filter(isElement)
                    .map(cell => [cell.tagName, attr(cell, 'scope'), normalize(text(cell))]),
            );

        expect(body).toEqual(
            keys.map(key => {
                // Some rows have no Splitwise statement: read the cells as CompareTable does.
                const cells: Record<string, string> = { ...compare.rows[key] };

                return [
                    ['th', 'row', cells.label],
                    ['td', undefined, cells.chipin],
                    ['td', undefined, cells.splitwise],
                    ['td', undefined, cells.tricount],
                ];
            }),
        );
        // The ChipIn column is highlighted; its currencies say what the stats block says.
        expect(
            table.filter(element => element.tagName === 'td' && hasClass(element, 'c-us')),
        ).toHaveLength(5);
        expect(compare.rows.currencies.chipin.startsWith(landing.stats.currenciesValue)).toBe(true);
        expect(all.filter(element => hasClass(element, 'c-card'))).toHaveLength(5);
        const sources = all.filter(element => hasClass(element, 'c-src'));
        const date = formatCheckedDate(locale);

        expect(COMPARISON_CHECKED).toBe('2026-12-01');
        expect(sources.map(element => normalize(text(element)))).toEqual([
            normalize(interpolate(compare.sources, { date })),
        ]);
        expect(text(sources[0] ?? section('compare'))).toContain(date);
    });

    test('SITE-020 SITE-031 "All use cases" and "Full comparison" lead to their pages', () => {
        const links = (id: string) =>
            elements(section(id))
                .filter(element => element.tagName === 'a' && !hasClass(element, 'p-more'))
                .map(link => [normalize(text(link)), attr(link, 'href')]);

        expect(links('uses')).toEqual([[landing.uses.all, localizedPath(locale, USE_CASES_SLUG)]]);
        expect(links('compare')).toEqual([
            [landing.compare.more, localizedPath(locale, COMPARE_SLUG)],
        ]);
    });

    test('SITE-003 the comparison shows facts only: no logos or other images, no ratings or ranking words', () => {
        const compareSection = section('compare');
        // The table and its sources line; "Full comparison" after it has its arrow icon.
        const table = elements(compareSection).find(element => hasAttr(element, 'data-compare'));

        expect(table).toBeTruthy();
        expect(
            elements(table ?? compareSection).filter(element =>
                ['img', 'svg', 'picture', 'image'].includes(element.tagName),
            ),
        ).toEqual([]);
        expect(visibleStrings(compareSection).filter(value => RANKING.test(value))).toEqual([]);
    });

    test('SITE-001 the home page claims no recurring payments or payment requests', () => {
        const { document } = page(locale);
        // The other products' cells state what they offer, and the sources line names their pages;
        // everything else on the page is about ChipIn.
        const theirs = elements(section('compare')).filter(
            element =>
                ((element.tagName === 'td' || element.tagName === 'dd') &&
                    !hasClass(element, 'c-us') &&
                    !(
                        element.parentNode &&
                        isElement(element.parentNode) &&
                        hasClass(element.parentNode, 'us')
                    )) ||
                hasClass(element, 'c-src'),
        );
        const excluded = theirs.flatMap(visibleStrings);
        const ours = visibleStrings(document).filter(value => {
            const index = excluded.indexOf(value);

            if (index === -1) {
                return true;
            }
            excluded.splice(index, 1);
            return false;
        });

        expect(theirs.length).toBeGreaterThan(10);
        expect(ours.filter(value => UNRELEASED.test(value))).toEqual([]);
        // The hero notes (#1048, owner decision): a recorded payment and a rent split by amounts.
        expect(normalize(text(document))).toContain(landing.notes.settled.title);
        expect(normalize(text(document))).toContain(landing.notes.split.title);
    });

    test('SITE-010 how it works: three numbered steps', () => {
        const how = elements(section('how'));

        expect(how.filter(element => element.tagName === 'h2')).toHaveLength(1);
        expect(
            how
                .filter(element => element.tagName === 'h3')
                .map(element => normalize(text(element))),
        ).toEqual([
            landing.how.steps.create.title,
            landing.how.steps.add.title,
            landing.how.steps.settle.title,
        ]);
        expect(how.filter(element => element.tagName === 'ol')).toHaveLength(1);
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

// #1223: the edge-to-edge pages (viewport-fit=cover) are drawn under the iOS status bar (iOS 26
// Safari and the home-screen app), so the header keeps the top safe-area inset clear or the bar
// hides it; elsewhere the inset is 0 and nothing moves.
describe('#1223 the header clears the iOS status bar', () => {
    const CHROME = readFileSync(new URL('apps/site/src/styles/chrome.css', REPO), 'utf8');

    test('the home page is edge to edge and its header is the safe-area header', () => {
        const all = elements(page('en').document);
        const viewport = all.find(
            element => element.tagName === 'meta' && attr(element, 'name') === 'viewport',
        );
        const header = all.find(element => element.tagName === 'header');

        expect(viewport && attr(viewport, 'content')).toContain('viewport-fit=cover');
        expect(header && hasClass(header, 'g-top')).toBe(true);
        // Only the header: the padding must not reach a section head or any other box.
        expect(all.filter(element => hasClass(element, 'g-top'))).toEqual([header]);
    });

    test('.g-top pads the top safe-area inset', () => {
        const rule = /(?:^|\n)\.g-top \{([^}]*)\}/.exec(CHROME)?.[1] ?? '';

        expect(rule).toContain('padding-top: env(safe-area-inset-top);');
    });
});
