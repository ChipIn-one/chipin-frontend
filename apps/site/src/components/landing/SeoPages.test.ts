import { existsSync, readFileSync } from 'node:fs';

import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';
import { beforeAll, describe, expect, test } from 'vitest';

import { checkPage } from '../../../integrations/seoGuard';
import { localizedPath, SUPPORTED_LOCALES, type SupportedLocale } from '../../i18n/locales';
import { interpolate, messages } from '../../i18n/ui';
import BaseLayout from '../../layouts/BaseLayout.astro';
import { appCreateGroupUrl, resolveAppOrigin } from '../../lib/appOrigin';
import { comparisonRows, formatCheckedDate, PRODUCT_NAMES, PRODUCTS } from '../../lib/comparison';
import { CONTACT_EMAILS } from '../../lib/siteLinks';
import { COMPARE_SLUG, USE_CASES_SLUG } from '../../lib/sitePages';
import { isHomeUseCase, USE_CASES } from '../../lib/useCaseScreens';
import CompareRoute from '../../pages/compare.astro';
import UseCasesRoute from '../../pages/use-cases.astro';

import ComparePage from './ComparePage.astro';
import HomePage from './HomePage.astro';
import UseCasesPage from './UseCasesPage.astro';

// #147: the use cases and comparison pages (Astro Container API, no build), in every locale, named
// by the KB public-site requirements. The site build, the sitemap and seoGuard run in CI.
type Node = DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.Document;
type Element = DefaultTreeAdapterTypes.Element;

const SITE_ROOT = new URL('../../../', import.meta.url);
const SITE = 'https://chipin.one';

const isElement = (node: Node | DefaultTreeAdapterTypes.ParentNode): node is Element =>
    'tagName' in node;

const elements = (node: Node): Element[] => [
    ...(isElement(node) ? [node] : []),
    ...('childNodes' in node ? node.childNodes : []).flatMap(child => elements(child)),
];

const attr = (element: Element, name: string): string | undefined =>
    element.attrs.find(attribute => attribute.name === name)?.value;

const hasClass = (element: Element, name: string): boolean =>
    (attr(element, 'class') ?? '').split(/\s+/).includes(name);

const text = (node: Node): string =>
    'value' in node && node.nodeName === '#text'
        ? node.value
        : ('childNodes' in node ? node.childNodes : []).map(text).join('');

const normalize = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Every text node and attribute value outside scripts: what a reader or a screen reader gets. */
const visibleStrings = (node: Node): string[] => {
    if (isElement(node) && node.tagName === 'script') {
        return [];
    }
    return [
        ...(node.nodeName === '#text' && 'value' in node ? [node.value] : []),
        ...(isElement(node) ? node.attrs.map(attribute => attribute.value) : []),
        ...('childNodes' in node ? node.childNodes : []).flatMap(visibleStrings),
    ];
};

// SITE-003: no wording that ranks one product above another, no ratings (as HomePage.test.ts).
const RANKING =
    /\b(?:better|best|worse|worst|winner|rating|ratings|stars?|top)\b|#1|★|лучш|хуже|худш|рейтинг|звёзд|победител/iu;

const APP_ORIGIN = resolveAppOrigin({ value: import.meta.env.PUBLIC_APP_ORIGIN, onVercel: false });

type PageName = 'home' | 'useCases' | 'compare' | 'privacy';

const rendered = new Map<string, string>();

beforeAll(async () => {
    const container = await AstroContainer.create();

    for (const locale of SUPPORTED_LOCALES) {
        const { meta } = messages(locale);
        const pages: Record<PageName, Promise<string>> = {
            home: container.renderToString(HomePage, { props: { locale } }),
            useCases: container.renderToString(UseCasesPage, { props: { locale } }),
            compare: container.renderToString(ComparePage, { props: { locale } }),
            // A legal page is BaseLayout with its slug (LegalPage.astro).
            privacy: container.renderToString(BaseLayout, {
                props: { locale, slug: 'privacy', title: meta.brand, description: meta.brand },
            }),
        };

        for (const [name, html] of Object.entries(pages)) {
            rendered.set(`${locale}/${name}`, await html);
        }
    }
});

const page = (locale: SupportedLocale, name: PageName) => {
    const html = rendered.get(`${locale}/${name}`) ?? '';

    return { html, document: parse(html) };
};

const find = (root: Node, predicate: (element: Element) => boolean): Element => {
    const found = elements(root).find(predicate);

    if (!found) {
        throw new Error('element not found');
    }
    return found;
};

const block = (locale: SupportedLocale, name: PageName, id: string): Element =>
    find(page(locale, name).document, element => attr(element, 'data-block') === id);

const jsonLd = (document: Node): unknown[] =>
    elements(document)
        .filter(
            element =>
                element.tagName === 'script' && attr(element, 'type') === 'application/ld+json',
        )
        .map(element => JSON.parse(text(element)) as unknown);

describe.each(SUPPORTED_LOCALES)('%s use cases page', locale => {
    const { landing, useCases } = messages(locale);

    test('SITE-020 five situations in order, each with who, the problem, the answer and a screen alt', () => {
        const all = elements(page(locale, 'useCases').document);
        const rows = elements(block(locale, 'useCases', 'uses')).filter(element =>
            hasClass(element, 'p-row'),
        );

        expect(rows.map(row => attr(row, 'id'))).toEqual([
            'trips',
            'flatmates',
            'couples',
            'events',
            'teams',
        ]);
        // Each anchor is unique on the page.
        for (const row of rows) {
            expect(all.filter(element => attr(element, 'id') === attr(row, 'id'))).toHaveLength(1);
        }
        for (const [index, row] of rows.entries()) {
            const id = USE_CASES[index]?.id ?? 'trips';
            const copy = isHomeUseCase(id) ? landing.uses.rows[id] : useCases.rows[id];
            const inRow = elements(row);
            const textOf = (name: string) =>
                inRow
                    .filter(element => hasClass(element, name))
                    .map(element => normalize(text(element)));

            expect(textOf('p-who')).toEqual([copy.who]);
            expect(textOf('p-pain')).toEqual([normalize(`${landing.uses.problem}${copy.problem}`)]);
            expect(textOf('p-sol')).toEqual([
                normalize(`${landing.uses.solution}${copy.solution}`),
            ]);
            expect(
                elements(find(row, element => hasClass(element, 'p-chips')))
                    .filter(element => element.tagName === 'li')
                    .map(element => normalize(text(element))),
            ).toEqual([copy.chip1, copy.chip2]);
            const shot = find(row, element => hasClass(element, 'p-shot'));

            expect([attr(shot, 'role'), attr(shot, 'aria-label')]).toEqual(['img', copy.alt]);
            expect(copy.alt.trim()).not.toBe('');
            // No stock photo and no "More about" link on this page.
            expect(inRow.filter(element => hasClass(element, 'p-photo'))).toEqual([]);
            expect(inRow.filter(element => hasClass(element, 'p-more'))).toEqual([]);
        }
    });

    test('SITE-020 one H1; the jump links lead to every situation in order', () => {
        const all = elements(page(locale, 'useCases').document);

        expect(
            all
                .filter(element => element.tagName === 'h1')
                .map(element => normalize(text(element))),
        ).toEqual([useCases.title]);
        const jump = find(page(locale, 'useCases').document, element =>
            hasClass(element, 's-jump'),
        );

        expect(attr(jump, 'aria-label')).toBe(useCases.jumpLabel);
        expect(
            elements(jump)
                .filter(element => element.tagName === 'a')
                .map(link => [attr(link, 'href'), normalize(text(link))]),
        ).toEqual(USE_CASES.map(({ id }) => [`#${id}`, useCases.jump[id]]));
    });

    test('SITE-020 the home page "More about" links resolve to these anchors', () => {
        const ids = new Set(
            elements(page(locale, 'useCases').document).map(element => attr(element, 'id')),
        );
        const prefix = `${localizedPath(locale, USE_CASES_SLUG)}#`;
        const more = elements(page(locale, 'home').document)
            .filter(element => hasClass(element, 'p-more'))
            .map(link => attr(link, 'href') ?? '');

        expect(more).toHaveLength(4);
        for (const href of more) {
            expect(href.startsWith(prefix)).toBe(true);
            expect(ids.has(href.slice(prefix.length))).toBe(true);
        }
    });

    test('SITE-021 "Create a group" in the hero and at the end opens the app sign-in, then group creation', () => {
        const href = appCreateGroupUrl(APP_ORIGIN, locale);

        expect(href).toContain('next=create-group');
        expect(
            elements(page(locale, 'useCases').document)
                .filter(element => element.tagName === 'a' && attr(element, 'href') === href)
                .map(link => normalize(text(link))),
        ).toEqual([useCases.cta, useCases.cta]);
    });
});

describe.each(SUPPORTED_LOCALES)('%s comparison page', locale => {
    const { compare, landing } = messages(locale);
    const date = formatCheckedDate(locale);

    test('SITE-030 every row for ChipIn, Splitwise and Tricount, cards on phones, one sources line with the date', () => {
        const table = find(
            block(locale, 'compare', 'compare'),
            element => element.tagName === 'table',
        );
        const keys = comparisonRows(false);

        expect(keys).toHaveLength(8);
        expect(
            elements(table)
                .filter(element => element.tagName === 'th' && attr(element, 'scope') === 'col')
                .map(element => normalize(text(element))),
        ).toEqual([compare.feature, ...PRODUCTS.map(product => PRODUCT_NAMES[product])]);
        const rows = elements(table).filter(
            element => element.tagName === 'tr' && attr(element, 'data-row'),
        );

        expect(rows.map(row => attr(row, 'data-row'))).toEqual(keys);
        for (const row of rows) {
            expect(row.childNodes.filter(isElement).map(cell => cell.tagName)).toEqual([
                'th',
                'td',
                'td',
                'td',
            ]);
        }
        expect(
            elements(block(locale, 'compare', 'compare')).filter(element =>
                hasClass(element, 'c-card'),
            ),
        ).toHaveLength(8);
        const sources = elements(page(locale, 'compare').document).filter(element =>
            hasClass(element, 'c-src'),
        );

        expect(sources.map(element => normalize(text(element)))).toEqual([
            normalize(interpolate(compare.sources, { date })),
        ]);
        expect(
            normalize(
                text(
                    find(page(locale, 'compare').document, element => hasClass(element, 's-date')),
                ),
            ),
        ).toBe(normalize(interpolate(compare.page.checked, { date })));
    });

    test('SITE-030 the Splitwise sign-up cell has no official source: a dash read as "Not stated"', () => {
        const row = find(
            block(locale, 'compare', 'compare'),
            element => element.tagName === 'tr' && attr(element, 'data-row') === 'signup',
        );
        const splitwise = row.childNodes.filter(isElement)[2];

        expect(splitwise && normalize(text(splitwise))).toBe(`—${compare.notStated}`);
        expect(
            elements(splitwise ?? row)
                .filter(element => hasClass(element, 'g-vh'))
                .map(element => text(element)),
        ).toEqual([compare.notStated]);
    });

    test('SITE-030 "Which one fits": three blocks, one per product, three points each', () => {
        const fit = block(locale, 'compare', 'fit');

        expect(
            elements(fit)
                .filter(element => element.tagName === 'h2')
                .map(element => normalize(text(element))),
        ).toEqual([compare.page.fitTitle]);
        const cards = elements(fit).filter(element => hasClass(element, 's-fitc'));

        expect(cards.map(card => attr(card, 'data-product'))).toEqual([...PRODUCTS]);
        for (const [index, card] of cards.entries()) {
            const copy = compare.page.fit[PRODUCTS[index] ?? 'chipin'];

            expect(
                elements(card)
                    .filter(element => element.tagName === 'h3')
                    .map(element => normalize(text(element))),
            ).toEqual([copy.title]);
            expect(
                elements(card)
                    .filter(element => element.tagName === 'li' && element !== card)
                    .map(element => normalize(text(element))),
            ).toEqual([copy.item1, copy.item2, copy.item3]);
        }
    });

    test('SITE-031 "Create a group" at the end; the home page short comparison links here', () => {
        const href = appCreateGroupUrl(APP_ORIGIN, locale);

        expect(
            elements(page(locale, 'compare').document)
                .filter(element => element.tagName === 'a' && attr(element, 'href') === href)
                .map(link => normalize(text(link))),
        ).toEqual([compare.page.cta]);
        expect(
            elements(block(locale, 'home', 'compare'))
                .filter(element => element.tagName === 'a')
                .map(link => [normalize(text(link)), attr(link, 'href')]),
        ).toEqual([[landing.compare.more, localizedPath(locale, COMPARE_SLUG)]]);
    });

    test('SITE-003 facts only: no logos or other images in the table, no ratings or ranking words', () => {
        const { document } = page(locale, 'compare');
        const main = find(document, element => element.tagName === 'main');

        expect(
            elements(block(locale, 'compare', 'compare')).filter(element =>
                ['img', 'svg', 'picture', 'image'].includes(element.tagName),
            ),
        ).toEqual([]);
        expect(visibleStrings(main).filter(value => RANKING.test(value))).toEqual([]);
        expect(JSON.stringify(jsonLd(document))).not.toMatch(/Review|Rating|Product|Offer/);
    });
});

describe.each(SUPPORTED_LOCALES)('%s final call to action', locale => {
    const { compare, useCases } = messages(locale);

    // Design v74: the landing final CTA block on one axis: the h2, one body line, then the button
    // with its line under it (the `s-fin` column).
    test.each([
        ['useCases', useCases.finalTitle, useCases.finalBody, useCases.cta, useCases.micro],
        [
            'compare',
            compare.page.finalTitle,
            compare.page.finalBody,
            compare.page.cta,
            compare.page.micro,
        ],
    ] as const)('%s: h2, body, button, the line under it', (name, title, body, cta, micro) => {
        const section = block(locale, name, 'coins');
        const inner = find(section, element => hasClass(element, 'vx-fin-in'));
        const actions = find(inner, element => hasClass(element, 'g-cta'));

        expect(section.tagName).toBe('section');
        expect(['g-field', 'vx-fin', 's-fin'].filter(cls => !hasClass(section, cls))).toEqual([]);
        expect(body).not.toBe('');
        expect(
            elements(inner)
                .filter(
                    element =>
                        element.tagName === 'h2' ||
                        hasClass(element, 'g-p') ||
                        hasClass(element, 'g-btn') ||
                        hasClass(element, 'g-micro'),
                )
                .map(element => [element.tagName, normalize(text(element))]),
        ).toEqual([
            ['h2', title],
            ['p', body],
            ['a', cta],
            ['p', micro],
        ]);
        expect(
            elements(actions)
                .filter(element => hasClass(element, 'g-btn') || hasClass(element, 'g-micro'))
                .map(element => element.tagName),
        ).toEqual(['a', 'p']);
    });

    test('the home page final call to action stays without the s-fin column', () => {
        expect(hasClass(block(locale, 'home', 'coins'), 's-fin')).toBe(false);
    });
});

describe.each(SUPPORTED_LOCALES)('%s links and indexing', locale => {
    const { meta, shared } = messages(locale);

    test.each(['home', 'privacy', 'useCases', 'compare'] as const)(
        'SITE-040 the %s footer links to the use cases and comparison pages in the page language',
        name => {
            const footer = find(
                page(locale, name).document,
                element => element.tagName === 'footer',
            );
            const links = elements(footer)
                .filter(element => element.tagName === 'a')
                .map(link => [normalize(text(link)), attr(link, 'href')]);

            // The desktop columns and the phone accordion: each link twice (the language links of
            // the page itself are left out).
            const named = (label: string) => links.filter(([name]) => name === label);

            expect(named(shared.footer.useCases)).toEqual([
                [shared.footer.useCases, localizedPath(locale, USE_CASES_SLUG)],
                [shared.footer.useCases, localizedPath(locale, USE_CASES_SLUG)],
            ]);
            expect(named(shared.footer.compare)).toEqual([
                [shared.footer.compare, localizedPath(locale, COMPARE_SLUG)],
                [shared.footer.compare, localizedPath(locale, COMPARE_SLUG)],
            ]);
            // No FAQ page yet (KB public-site open questions).
            expect(links.filter(([, href]) => /faq/i.test(href ?? ''))).toEqual([]);
        },
    );

    test.each(['home', 'privacy', 'useCases', 'compare'] as const)(
        'SITE-050 the %s footer Contact column lists the public addresses as mailto links',
        name => {
            const footer = find(
                page(locale, name).document,
                element => element.tagName === 'footer',
            );
            const mailto = elements(footer)
                .filter(element => element.tagName === 'a')
                .map((link): [string, string] => [normalize(text(link)), attr(link, 'href') ?? ''])
                .filter(([, href]) => href.startsWith('mailto:'));
            const expected = Object.values(CONTACT_EMAILS).map(email => [email, `mailto:${email}`]);

            // The desktop columns and the phone accordion: each address twice.
            expect(mailto).toEqual([...expected, ...expected]);
            expect(
                elements(footer)
                    .filter(element => element.tagName === 'h3')
                    .map(heading => normalize(text(heading))),
            ).toContain(shared.footer.contact);
        },
    );

    test.each([
        ['useCases', USE_CASES_SLUG],
        ['compare', COMPARE_SLUG],
    ] as const)(
        'SITE-041 the %s page: its title, canonical URL, hreflang alternates and BreadcrumbList',
        (name, slug) => {
            const { document, html } = page(locale, name);
            const all = elements(document);
            const links = (rel: string) =>
                all
                    .filter(element => element.tagName === 'link' && attr(element, 'rel') === rel)
                    .map(element => [attr(element, 'hreflang'), attr(element, 'href')]);

            expect(normalize(text(find(document, element => element.tagName === 'title')))).toBe(
                meta[name].title,
            );
            expect(
                all
                    .filter(
                        element =>
                            element.tagName === 'meta' && attr(element, 'name') === 'description',
                    )
                    .map(element => attr(element, 'content')),
            ).toEqual([meta[name].description]);
            expect(all.filter(element => attr(element, 'name') === 'robots')).toEqual([]);
            expect(links('canonical')).toEqual([
                [undefined, `${SITE}${localizedPath(locale, slug)}`],
            ]);
            expect(links('alternate')).toEqual([
                ...SUPPORTED_LOCALES.map(target => [
                    target,
                    `${SITE}${localizedPath(target, slug)}`,
                ]),
                ['x-default', `${SITE}${localizedPath('en', slug)}`],
            ]);
            const crumb =
                name === 'useCases' ? messages(locale).useCases : messages(locale).compare.page;

            expect(jsonLd(document)).toEqual([
                {
                    '@context': 'https://schema.org',
                    '@type': 'BreadcrumbList',
                    itemListElement: [
                        {
                            '@type': 'ListItem',
                            position: 1,
                            name: crumb.home,
                            item: `${SITE}${localizedPath(locale, '')}`,
                        },
                        {
                            '@type': 'ListItem',
                            position: 2,
                            name: crumb.crumb,
                            item: `${SITE}${localizedPath(locale, slug)}`,
                        },
                    ],
                },
            ]);
            // The visible breadcrumb says the same; the current page is not a link.
            const breadcrumb = find(document, element => hasClass(element, 'u-crumb'));

            // Two items, home and this page: the chevron between them is not an item of its own.
            expect(elements(breadcrumb).filter(element => element.tagName === 'li')).toHaveLength(
                2,
            );

            expect(
                elements(breadcrumb)
                    .filter(element => element.tagName === 'a')
                    .map(link => [normalize(text(link)), attr(link, 'href')]),
            ).toEqual([[crumb.home, localizedPath(locale, '')]]);
            expect(
                elements(breadcrumb)
                    .filter(element => attr(element, 'aria-current') === 'page')
                    .map(element => normalize(text(element))),
            ).toEqual([crumb.crumb]);
            expect(
                checkPage({
                    file: `${locale}/${slug}/index.html`,
                    html,
                    script: () => ({ size: 0, imports: [] }),
                }),
            ).toEqual([]);
        },
    );

    test.each(['useCases', 'compare'] as const)(
        'SITE-041 the %s page is readable without JavaScript: no <noscript> content, every in-page link resolves',
        name => {
            const { document } = page(locale, name);
            const main = find(document, element => element.tagName === 'main');
            const ids = new Set(elements(document).map(element => attr(element, 'id')));

            expect(elements(main).filter(element => element.tagName === 'noscript')).toEqual([]);
            expect(elements(main).filter(element => element.tagName === 'button')).toEqual([]);
            // The header has no section anchors here: they belong to the home page.
            expect(
                elements(document)
                    .map(element => attr(element, 'href') ?? '')
                    .filter(href => href.startsWith('#') && !ids.has(href.slice(1))),
            ).toEqual([]);
        },
    );
});

describe('SITE-041 the routes', () => {
    test.each([
        [USE_CASES_SLUG, UseCasesRoute],
        [COMPARE_SLUG, CompareRoute],
    ] as const)('/%s renders the default-locale page', async (slug, route) => {
        const container = await AstroContainer.create();
        const html = await container.renderToString(route);

        expect(html).toContain(`<link rel="canonical" href="${SITE}/${slug}">`);
    });

    test.each([USE_CASES_SLUG, COMPARE_SLUG])(
        '%s has a page in every locale and a redirect from its trailing-slash form',
        slug => {
            expect(existsSync(new URL(`src/pages/${slug}.astro`, SITE_ROOT))).toBe(true);
            expect(existsSync(new URL(`src/pages/[locale]/${slug}.astro`, SITE_ROOT))).toBe(true);
            const vercel = JSON.parse(readFileSync(new URL('vercel.json', SITE_ROOT), 'utf8')) as {
                redirects: { source: string; destination: string; statusCode: number }[];
            };

            for (const locale of SUPPORTED_LOCALES) {
                const path = localizedPath(locale, slug);

                expect(vercel.redirects).toContainEqual({
                    source: `${path}/`,
                    destination: path,
                    statusCode: 301,
                });
            }
        },
    );

    test('the sitemap filter keeps the pages (only 404 and the invite pages are left out)', () => {
        const config = readFileSync(new URL('astro.config.ts', SITE_ROOT), 'utf8');
        const filter = /filter: page => !(\/.*\/)\.test\(page\)/.exec(config)?.[1];

        expect(filter).toBeTruthy();
        const pattern = new RegExp((filter ?? '').slice(1, -1));

        for (const locale of SUPPORTED_LOCALES) {
            for (const slug of [USE_CASES_SLUG, COMPARE_SLUG]) {
                expect(pattern.test(`${SITE}${localizedPath(locale, slug)}/`)).toBe(false);
            }
        }
        expect(pattern.test(`${SITE}/join/group/`)).toBe(true);
    });
});
