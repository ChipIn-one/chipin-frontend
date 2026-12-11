import { describe, expect, test } from 'vitest';

import {
    SENTRY_UPLOAD_SOURCEMAPS,
    shouldEmitWorkersSourcemaps,
    shouldUploadSourcemaps,
} from './sentry-sourcemaps';

test('uploads source maps for a Vercel production build', () => {
    expect(shouldUploadSourcemaps({ VERCEL: '1', VERCEL_ENV: 'production' })).toBe(true);
});

test.each([
    ['Vercel preview', { VERCEL: '1', VERCEL_ENV: 'preview', SENTRY_AUTH_TOKEN: 'token' }],
    ['Vercel development', { VERCEL: '1', VERCEL_ENV: 'development' }],
    ['local', {}],
    ['CI', { CI: 'true', SENTRY_AUTH_TOKEN: 'token' }],
    ['production env outside Vercel', { VERCEL_ENV: 'production' }],
    ['Workers production', { CHIPIN_DEPLOY_TARGET: 'production', SENTRY_AUTH_TOKEN: 'token' }],
    ['Workers preview', { CHIPIN_DEPLOY_TARGET: 'preview' }],
])('skips the source map upload for a %s build', (_name, env) => {
    expect(shouldUploadSourcemaps(env)).toBe(false);
});

// The Vercel rule does not read CHIPIN_DEPLOY_TARGET (dual run, spec §8).
test('keeps the Vercel production upload whatever CHIPIN_DEPLOY_TARGET says', () => {
    for (const target of [undefined, 'preview', 'development', 'production']) {
        expect(
            shouldUploadSourcemaps({
                VERCEL: '1',
                VERCEL_ENV: 'production',
                CHIPIN_DEPLOY_TARGET: target,
            }),
        ).toBe(true);
    }
});

describe('shouldEmitWorkersSourcemaps', () => {
    test('emits for the tagged Workers production build', () => {
        expect(shouldEmitWorkersSourcemaps({ CHIPIN_DEPLOY_TARGET: 'production' }, true)).toBe(
            true,
        );
    });

    test.each([
        ['untagged production', { CHIPIN_DEPLOY_TARGET: 'production' }, false],
        ['preview', { CHIPIN_DEPLOY_TARGET: 'preview' }, true],
        ['development', { CHIPIN_DEPLOY_TARGET: 'development' }, true],
        ['no target', {}, true],
        ['Vercel production', { VERCEL: '1', VERCEL_ENV: 'production' }, true],
        [
            'Vercel with a target',
            { VERCEL: '1', VERCEL_ENV: 'production', CHIPIN_DEPLOY_TARGET: 'production' },
            true,
        ],
    ])('does not emit for %s', (_name, env, isRelease) => {
        expect(shouldEmitWorkersSourcemaps(env, isRelease)).toBe(false);
    });
});

// #1261: `filesToDeleteAfterUpload` is deprecated in @sentry/vite-plugin 11.24 and removed in 12.
describe('SENTRY_UPLOAD_SOURCEMAPS', () => {
    test('removes every source map from the build output with sourcemaps.delete', () => {
        expect(SENTRY_UPLOAD_SOURCEMAPS.delete).toBe(true);
        expect(SENTRY_UPLOAD_SOURCEMAPS).not.toHaveProperty('filesToDeleteAfterUpload');
        expect(SENTRY_UPLOAD_SOURCEMAPS).not.toHaveProperty('deleteSourcemapsAfterUpload');
    });

    test('uploads the same assets as before', () => {
        expect(SENTRY_UPLOAD_SOURCEMAPS.assets).toBe('./dist/**');
        expect(SENTRY_UPLOAD_SOURCEMAPS.ignore).toEqual([
            '**/node_modules/**',
            './dist/assets/rolldown-runtime-*.js',
        ]);
    });
});
