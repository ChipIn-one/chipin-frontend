import { describe, expect, it } from 'vitest';

import {
    LOCAL_DEV_SERVER_ORIGIN,
    OFFLINE_WRITES_DEV_SERVER_ORIGIN,
    resolveE2eBasicAuth,
    resolveE2eTarget,
    resolveOfflineWritesOrigin,
} from './config';

describe('resolveE2eTarget', () => {
    it('starts the local dev server when no target is given', () => {
        expect(resolveE2eTarget({})).toEqual({
            baseUrl: LOCAL_DEV_SERVER_ORIGIN,
            kind: 'local-dev-server',
        });
        expect(resolveE2eTarget({ CHIPIN_E2E_BASE_URL: '  ' })).toEqual({
            baseUrl: LOCAL_DEV_SERVER_ORIGIN,
            kind: 'local-dev-server',
        });
    });

    it.each(['http://localhost:5173', 'http://localhost:4173/', 'http://127.0.0.1:5173'])(
        'accepts the local app origin %s',
        baseUrl => {
            expect(resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl })).toEqual({
                baseUrl: baseUrl.replace(/\/$/, ''),
                kind: 'local',
            });
        },
    );

    it.each([
        'https://chipin-frontend-fzwunx6is-sylliks-projects.vercel.app',
        'https://chipin-frontend-git-test-issue-663-sylliks-projects.vercel.app/',
    ])("accepts and normalizes this project's Vercel Preview origin %s", baseUrl => {
        expect(resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl })).toEqual({
            baseUrl: baseUrl.replace(/\/$/, ''),
            kind: 'vercel-preview',
        });
    });

    it.each([
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
        'https://pr-1215-chipin-app-preview.olegbalah.workers.dev/',
        'https://master-chipin-app-preview.olegbalah.workers.dev',
    ])(
        'accepts and normalizes a Workers version or alias host of chipin-app-preview %s',
        baseUrl => {
            expect(resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl })).toEqual({
                baseUrl: baseUrl.replace(/\/$/, ''),
                kind: 'workers-preview',
            });
        },
    );

    it.each([
        'https://chipin.one',
        'https://www.chipin.one/',
        'https://app.chipin.one',
        'https://api.chipin.one',
        'http://chipin.one',
        'https://app.chipin.one:8443',
        'https://chipin.one/dashboard',
    ])('rejects the production origin %s before anything else', baseUrl => {
        expect(() => resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl })).toThrow(
            'Production e2e target is forbidden',
        );
    });

    it.each([
        'not-a-url',
        'https://localhost:5173',
        'http://example.com',
        'https://dev.chipin.one',
        'https://app-dev.chipin.one',
        'https://api-dev.chipin.one',
        'https://preview.vercel.app',
        'https://chipin-frontend-git-test-chipin.vercel.app',
        'https://other-app-fzwunx6is-sylliks-projects.vercel.app',
        'https://chipin-frontend-fzwunx6is-other-team.vercel.app',
        'https://chipin-frontend--sylliks-projects.vercel.app',
        'https://chipin-frontend-sylliks-projects.vercel.app',
        'https://x.chipin-frontend-fzwunx6is-sylliks-projects.vercel.app',
        'https://chipin-frontend-fzwunx6is-sylliks-projects.vercel.app.example.com',
        'http://chipin-frontend-fzwunx6is-sylliks-projects.vercel.app',
        'https://chipin-frontend-fzwunx6is-sylliks-projects.vercel.app:8443',
        'http://preview.vercel.app',
        'https://preview.vercel.app:8443',
        'https://.vercel.app',
        'https://vercel.app',
        'https://preview.vercel.app.example.com',
        'https://user:password@preview.vercel.app',
        'https://preview.vercel.app/dashboard',
        'https://preview.vercel.app?query=1',
        'https://preview.vercel.app#hash',
        'http://localhost:5173/settings',
        // The fixed preview host: what it serves changes with every pin (spec §5.3).
        'https://app-preview.chipin.one',
        'https://chipin-app-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-dev.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-site-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-preview.other.workers.dev',
        'https://a.1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev.example.com',
        'https://1A2B3C4D-chipin-app-preview.olegbalah.workers.dev.evil',
        'http://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev:8443',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev/dashboard',
        'https://1a2b3c4d_x-chipin-app-preview.olegbalah.workers.dev',
    ])('rejects a non-allowlisted or malformed target: %s', baseUrl => {
        expect(() => resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl })).toThrow();
    });
});

describe('resolveE2eBasicAuth', () => {
    it('returns both staging Basic credentials', () => {
        expect(
            resolveE2eBasicAuth({
                CHIPIN_CONTRACT_SWAGGER_USER: 'e2e-user',
                CHIPIN_CONTRACT_SWAGGER_PASSWORD: 'e2e-password',
            }),
        ).toEqual({ password: 'e2e-password', username: 'e2e-user' });
    });

    it.each([
        {},
        { CHIPIN_CONTRACT_SWAGGER_USER: 'e2e-user' },
        { CHIPIN_CONTRACT_SWAGGER_PASSWORD: 'e2e-password' },
        { CHIPIN_CONTRACT_SWAGGER_USER: ' ', CHIPIN_CONTRACT_SWAGGER_PASSWORD: 'e2e-password' },
        { CHIPIN_CONTRACT_SWAGGER_USER: 'e2e-user', CHIPIN_CONTRACT_SWAGGER_PASSWORD: '' },
    ])('requires both credentials and names them without their values', environment => {
        expect(() => resolveE2eBasicAuth(environment)).toThrow(
            'E2E provisioning requires the staging Basic credentials CHIPIN_CONTRACT_SWAGGER_USER and CHIPIN_CONTRACT_SWAGGER_PASSWORD',
        );
    });
});

describe('resolveOfflineWritesOrigin', () => {
    it('is the second dev server, with the flag on, only for the local dev server target', () => {
        expect(resolveOfflineWritesOrigin(resolveE2eTarget({}))).toBe(
            OFFLINE_WRITES_DEV_SERVER_ORIGIN,
        );
        expect(OFFLINE_WRITES_DEV_SERVER_ORIGIN).not.toBe(LOCAL_DEV_SERVER_ORIGIN);
    });

    it('is an origin the staging CORS allowlist has (localhost 5173 and 4173, AUTH-055)', () => {
        expect(OFFLINE_WRITES_DEV_SERVER_ORIGIN).toBe('http://localhost:4173');
    });

    it.each([
        'http://localhost:4173',
        'https://chipin-frontend-abc123-sylliks-projects.vercel.app',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
    ])('is null for the given target %s, built with its own flag', baseUrl => {
        expect(resolveOfflineWritesOrigin(resolveE2eTarget({ CHIPIN_E2E_BASE_URL: baseUrl }))).toBe(
            null,
        );
    });
});
