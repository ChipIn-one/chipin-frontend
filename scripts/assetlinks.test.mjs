import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// chipin-frontend#1177. Digital Asset Links served at https://{app,}.chipin.one/.well-known/
// assetlinks.json. The Android TWA (android/twa/twa-manifest.json) opens without a URL bar only
// when an `android_app` statement names its package and the Play signing fingerprints; a
// placeholder statement must never ship.
const ASSETLINKS_FILES = [
    'apps/app/public/.well-known/assetlinks.json',
    'apps/site/public/.well-known/assetlinks.json',
];
const TWA_MANIFEST = 'android/twa/twa-manifest.json';

const HANDLE_ALL_URLS = 'delegate_permission/common.handle_all_urls';
const WEB_SITE = /^https:\/\/[a-z0-9.-]+$/u;
const SHA256_FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/u;
// 00:00:…:00, FF:FF:…:FF and the like: a placeholder, never a real certificate digest.
const isAllSameByte = fingerprint => new Set(fingerprint.split(':')).size === 1;

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const twaManifest = readJson(TWA_MANIFEST);

/**
 * Returns the problems of an assetlinks.json document; an empty list means it is valid.
 * @param {unknown} statements the parsed document
 * @param {string} packageId the TWA package an `android_app` statement must name
 * @returns {string[]}
 */
const validateAssetLinks = (statements, packageId) => {
    if (!Array.isArray(statements) || statements.length === 0) {
        return ['the document is not a non-empty array'];
    }
    const errors = [];
    statements.forEach((statement, index) => {
        const at = `statement ${index}`;
        const relation = statement?.relation;
        if (!Array.isArray(relation) || !relation.includes(HANDLE_ALL_URLS)) {
            errors.push(`${at}: relation lacks ${HANDLE_ALL_URLS}`);
        }
        const target = statement?.target;
        switch (target?.namespace) {
            case 'web':
                if (typeof target.site !== 'string' || !WEB_SITE.test(target.site)) {
                    errors.push(
                        `${at}: web site ${JSON.stringify(target.site)} is not an https origin`,
                    );
                }
                break;
            case 'android_app': {
                if (target.package_name !== packageId) {
                    errors.push(
                        `${at}: package_name ${JSON.stringify(target.package_name)} is not ${packageId}`,
                    );
                }
                const fingerprints = target.sha256_cert_fingerprints;
                if (!Array.isArray(fingerprints) || fingerprints.length === 0) {
                    errors.push(`${at}: sha256_cert_fingerprints is empty`);
                } else if (
                    !fingerprints.every(
                        value => typeof value === 'string' && SHA256_FINGERPRINT.test(value),
                    )
                ) {
                    errors.push(`${at}: a fingerprint is not a colon-separated uppercase SHA-256`);
                } else if (fingerprints.some(isAllSameByte)) {
                    errors.push(`${at}: a fingerprint repeats one byte 32 times (a placeholder)`);
                }
                break;
            }
            default:
                errors.push(
                    `${at}: namespace ${JSON.stringify(target?.namespace)} is not web or android_app`,
                );
        }
    });
    return errors;
};

const PACKAGE_ID = 'one.chipin.app';
const FINGERPRINT = Array.from({ length: 32 }, (_, index) =>
    (index * 7).toString(16).toUpperCase().padStart(2, '0'),
).join(':');
const web = site => ({ relation: [HANDLE_ALL_URLS], target: { namespace: 'web', site } });
const android = (packageName, fingerprints) => ({
    relation: [HANDLE_ALL_URLS],
    target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
    },
});

describe('assetlinks.json (chipin-frontend#1177)', () => {
    test.each(ASSETLINKS_FILES)('%s is valid and keeps the app.chipin.one web statement', path => {
        const statements = readJson(path);
        expect(validateAssetLinks(statements, twaManifest.packageId)).toEqual([]);
        expect(statements).toContainEqual(web('https://app.chipin.one'));
    });

    test('the TWA manifest targets app.chipin.one with the Custom Tabs fallback', () => {
        expect(twaManifest.host).toBe('app.chipin.one');
        expect(twaManifest.fallbackType).toBe('customtabs');
    });

    test('the sample fingerprint is well-formed and not a repeated byte', () => {
        expect(FINGERPRINT).toMatch(SHA256_FINGERPRINT);
        expect(isAllSameByte(FINGERPRINT)).toBe(false);
    });

    test('the validator accepts a web and a complete android_app statement', () => {
        expect(
            validateAssetLinks(
                [web('https://app.chipin.one'), android(PACKAGE_ID, [FINGERPRINT])],
                PACKAGE_ID,
            ),
        ).toEqual([]);
    });

    test.each([
        ['an object instead of an array', { relation: [HANDLE_ALL_URLS] }],
        ['an empty array', []],
        [
            'a statement without handle_all_urls',
            [
                {
                    relation: ['delegate_permission/common.get_login_creds'],
                    target: web('https://app.chipin.one').target,
                },
            ],
        ],
        ['a web site over http', [web('http://app.chipin.one')]],
        ['a web site with a path', [web('https://app.chipin.one/')]],
        ['an android_app with another package', [android('one.chipin.other', [FINGERPRINT])]],
        ['an android_app without fingerprints', [android(PACKAGE_ID, [])]],
        ['an android_app with a placeholder fingerprint', [android(PACKAGE_ID, ['TODO'])]],
        [
            'an android_app with a lowercase fingerprint',
            [android(PACKAGE_ID, [FINGERPRINT.toLowerCase()])],
        ],
        [
            'an android_app with an all-zero fingerprint',
            [android(PACKAGE_ID, [Array(32).fill('00').join(':')])],
        ],
        [
            'an android_app with an all-FF fingerprint',
            [android(PACKAGE_ID, [FINGERPRINT, Array(32).fill('FF').join(':')])],
        ],
        [
            'an android_app with a SHA-1 fingerprint',
            [android(PACKAGE_ID, [FINGERPRINT.split(':').slice(0, 20).join(':')])],
        ],
        [
            'another namespace',
            [
                {
                    relation: [HANDLE_ALL_URLS],
                    target: { namespace: 'ios_app', site: 'https://app.chipin.one' },
                },
            ],
        ],
    ])('the validator rejects %s', (_, statements) => {
        expect(validateAssetLinks(statements, PACKAGE_ID)).not.toEqual([]);
    });
});
