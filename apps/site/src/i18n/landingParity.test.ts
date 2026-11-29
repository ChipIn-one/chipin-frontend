import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { SUPPORTED_LOCALES, type SupportedLocale } from './locales';

// The home page ties to the app (spec 04 row 04-3b1, #217). Since #217 the site landing has its own
// texts (the approved design copy), so it is no longer a copy of the app landing; what stays tied
// to the app: the `<title>` and description are the app meta home ones, and the device mock's
// bottom nav uses the app's nav labels (packages/i18n-content common nav.*). The claim checks
// below keep the owner decisions of #977, #986 and #987 on the site and app landing texts and
// llms.txt. #217 (owner, 2026-11-29) shows conversion between currencies and payment details sent
// with a request as ready features, so #985 now applies to llms.txt only and #977 to receipts.
const REPO = new URL('../../../../', import.meta.url);
const SITE_LOCALES = new URL('./locales/', import.meta.url);

const readJson = (url: URL): unknown => JSON.parse(readFileSync(url, 'utf8'));
const appJson = (locale: SupportedLocale, namespace: string): unknown =>
    namespace === 'common'
        ? readJson(new URL(`packages/i18n-content/common/${locale}.json`, REPO))
        : readJson(new URL(`apps/app/src/i18n/locales/${locale}/${namespace}.json`, REPO));
const siteJson = (locale: SupportedLocale, file: string): unknown =>
    readJson(new URL(`${locale}/${file}.json`, SITE_LOCALES));
const LLMS_TXT = readFileSync(new URL('apps/site/public/llms.txt', REPO), 'utf8');

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every string leaf. */
const leaves = (value: unknown): unknown[] =>
    isRecord(value) ? Object.values(value).flatMap(leaves) : [value];

/** The value at a dotted key. */
const lookup = (tree: unknown, key: string): unknown =>
    key.split('.').reduce<unknown>((node, part) => (isRecord(node) ? node[part] : undefined), tree);

describe.each(SUPPORTED_LOCALES)('%s home page ties to the app', locale => {
    const landingTexts = () =>
        [siteJson(locale, 'landing'), siteJson(locale, 'shared'), appJson(locale, 'landing')]
            .flatMap(leaves)
            .map(String);

    test('the title and description are the app meta home ones', () => {
        const site = lookup(siteJson(locale, 'meta'), 'home');
        const app = lookup(appJson(locale, 'meta'), 'home');

        expect(lookup(app, 'title')).toEqual(expect.any(String));
        expect(lookup(app, 'description')).toEqual(expect.any(String));
        expect(site).toEqual({
            title: lookup(app, 'title'),
            description: lookup(app, 'description'),
        });
    });

    test('the device mock nav labels are the app nav labels', () => {
        const nav = lookup(appJson(locale, 'common'), 'nav');

        expect(isRecord(nav) && Object.keys(nav).length).toBe(4);
        expect(lookup(siteJson(locale, 'landing'), 'device.nav')).toEqual(nav);
    });

    test('#977: site and app landing texts and llms.txt claim no receipts', () => {
        expect(
            [...landingTexts(), LLMS_TXT].filter(text => /receipt|(?<![а-яё])чек/iu.test(text)),
        ).toEqual([]);
    });

    test('#985: llms.txt makes no currency conversion claim', () => {
        expect(/convert|conversion|конверт/iu.test(LLMS_TXT)).toBe(false);
    });

    test('#986: site and app landing texts and llms.txt make no join-without-signup claim', () => {
        const noSignup =
            /no sign-?up|without sign(ing)?[ -]?up|sign-?up (is )?not required|регистрац\S* не нужн|без регистрац|no account (is )?(needed|required)|без аккаунт|не нужно регистр/iu;

        expect([...landingTexts(), LLMS_TXT].filter(text => noSignup.test(text))).toEqual([]);
    });

    test('#987: site and app landing texts and llms.txt make no budget claim', () => {
        expect([...landingTexts(), LLMS_TXT].filter(text => /budget|бюджет/iu.test(text))).toEqual(
            [],
        );
    });
});
