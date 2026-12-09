import { describe, expect, test } from 'vitest';

import { appCreateGroupUrl, appLoginUrl, PROD_APP_ORIGIN, resolveAppOrigin } from './appOrigin';

describe('resolveAppOrigin', () => {
    test('returns a bare https origin', () => {
        expect(resolveAppOrigin({ value: 'https://app-dev.chipin.one', onVercel: true })).toBe(
            'https://app-dev.chipin.one',
        );
    });

    test('falls back to the prod app outside Vercel', () => {
        expect(resolveAppOrigin({ value: undefined, onVercel: false })).toBe(PROD_APP_ORIGIN);
        expect(resolveAppOrigin({ value: '', onVercel: false })).toBe(PROD_APP_ORIGIN);
    });

    test('a Vercel build must set it', () => {
        expect(() => resolveAppOrigin({ value: undefined, onVercel: true })).toThrow(/must be set/);
    });

    test.each([
        'http://app.chipin.one',
        'https://app.chipin.one/',
        'https://app.chipin.one/login',
        'app.chipin.one',
        'javascript:alert(1)',
    ])('rejects %s', value => {
        expect(() => resolveAppOrigin({ value, onVercel: false })).toThrow(/PUBLIC_APP_ORIGIN/);
    });
});

// docs/architecture/workers-release-flow.md §4: required whenever CHIPIN_DEPLOY_TARGET is set; the
// Vercel rule above stays as it is.
describe('resolveAppOrigin in a Workers deploy build (CHIPIN_DEPLOY_TARGET)', () => {
    test.each([
        ['production', 'https://app.chipin.one'],
        ['development', 'https://app-dev.chipin.one'],
        ['preview', 'https://app-dev.chipin.one'],
    ])('%s accepts %s', (deployTarget, value) => {
        expect(resolveAppOrigin({ value, onVercel: false, deployTarget })).toBe(value);
    });

    test.each(['production', 'development', 'preview'])('%s must set it', deployTarget => {
        expect(() => resolveAppOrigin({ value: undefined, onVercel: false, deployTarget })).toThrow(
            /PUBLIC_APP_ORIGIN must be set for CHIPIN_DEPLOY_TARGET/,
        );
        expect(() => resolveAppOrigin({ value: '', onVercel: false, deployTarget })).toThrow(
            /must be set/,
        );
    });

    test.each([
        ['production', 'https://app-dev.chipin.one'],
        ['development', 'https://app.chipin.one'],
        ['preview', 'https://app.chipin.one'],
    ])('%s refuses %s', (deployTarget, value) => {
        expect(() => resolveAppOrigin({ value, onVercel: false, deployTarget })).toThrow(
            /does not match CHIPIN_DEPLOY_TARGET/,
        );
    });

    test('refuses an unknown target', () => {
        expect(() =>
            resolveAppOrigin({
                value: 'https://app.chipin.one',
                onVercel: false,
                deployTarget: 'staging',
            }),
        ).toThrow(/Unsupported CHIPIN_DEPLOY_TARGET/);
    });

    test.each(['production', 'development', 'preview'])(
        'refuses %s in a Vercel build (one platform decides, as the app)',
        deployTarget => {
            for (const value of [
                undefined,
                'https://app.chipin.one',
                'https://app-dev.chipin.one',
            ]) {
                expect(() => resolveAppOrigin({ value, onVercel: true, deployTarget })).toThrow(
                    'CHIPIN_DEPLOY_TARGET must not be set in a Vercel build',
                );
            }
        },
    );

    test('an unset or empty target keeps the Vercel, local and CI rules', () => {
        for (const deployTarget of [undefined, '']) {
            expect(resolveAppOrigin({ value: undefined, onVercel: false, deployTarget })).toBe(
                PROD_APP_ORIGIN,
            );
            expect(() =>
                resolveAppOrigin({ value: undefined, onVercel: true, deployTarget }),
            ).toThrow(/Vercel build/);
            expect(
                resolveAppOrigin({ value: 'https://app.chipin.one', onVercel: true, deployTarget }),
            ).toBe('https://app.chipin.one');
            expect(
                resolveAppOrigin({
                    value: 'https://app-dev.chipin.one',
                    onVercel: true,
                    deployTarget,
                }),
            ).toBe('https://app-dev.chipin.one');
        }
    });
});

// Spec 04 §4.4 (row 04-3b1): the site's sign-in buttons.
describe('appLoginUrl', () => {
    test('"Sign in/Get started" opens the app sign-in in the page language', () => {
        expect(appLoginUrl('https://app.chipin.one', 'ru')).toBe(
            'https://app.chipin.one/login?locale=ru',
        );
        expect(appLoginUrl('https://app-dev.chipin.one', 'en')).toBe(
            'https://app-dev.chipin.one/login?locale=en',
        );
    });

    test('"Open ChipIn" opens the app sign-in without a language', () => {
        expect(appLoginUrl('https://app.chipin.one')).toBe('https://app.chipin.one/login');
    });
});

// #147 (KB SITE-021, SITE-031): "Create a group" on the use cases and comparison pages.
describe('appCreateGroupUrl', () => {
    test('opens the app sign-in in the page language, then group creation', () => {
        expect(appCreateGroupUrl('https://app.chipin.one', 'ru')).toBe(
            'https://app.chipin.one/login?locale=ru&next=create-group',
        );
    });
});
