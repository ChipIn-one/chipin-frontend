// Spec 04 §2.11 (04-2d): the app is served from the host root; the SW registration path, its scope
// and the manifest link are built on `base`.
import type { PluginOption, UserConfig } from 'vite';
import { afterEach, describe, expect, test, vi } from 'vitest';

import viteConfig, {
    resolveSentryBuildConfig,
    resolveSentryUploadConfig,
    resolveWorkersSourcemaps,
} from './vite.config.ts';

const resolveConfig = (): UserConfig => {
    if (typeof viteConfig !== 'function') {
        throw new TypeError('vite.config.ts must export a config function');
    }
    const config = viteConfig({ command: 'build', mode: 'test', isSsrBuild: false });

    if (config instanceof Promise) {
        throw new TypeError('vite.config.ts must resolve synchronously');
    }
    return config;
};

const pluginNames = (plugins: readonly PluginOption[] | undefined): string[] =>
    (plugins ?? []).flatMap((plugin): string[] => {
        if (Array.isArray(plugin)) {
            return pluginNames(plugin);
        }
        return plugin !== null && typeof plugin === 'object' && 'name' in plugin
            ? [plugin.name]
            : [];
    });

afterEach(() => {
    vi.unstubAllEnvs();
});

test('base is /', () => {
    expect(resolveConfig().base).toBe('/');
});

// The Vercel rules of today, unchanged during the dual run (docs/architecture/workers-release-flow.md
// §4, §8; removed in PR 6).
describe('Sentry build config of a Vercel build (unchanged)', () => {
    test.each([
        ['preview', 'dev', { enabled: true, environment: 'preview' }],
        ['development', undefined, { enabled: false, environment: 'development' }],
        ['production', 'prod', { enabled: true, environment: 'production' }],
        ['production', 'dev', { enabled: true, environment: 'development' }],
    ])('VERCEL_ENV=%s, VITE_CHIPIN_ENV=%s', (vercelEnv, chipInEnv, expected) => {
        const env: Record<string, string> = { VERCEL: '1', VERCEL_ENV: vercelEnv };

        if (chipInEnv !== undefined) {
            env.VITE_CHIPIN_ENV = chipInEnv;
        }
        expect(resolveSentryBuildConfig(env, false)).toEqual(expected);
        expect(resolveSentryBuildConfig(env, true)).toEqual(expected);
    });

    test.each([
        [{ VERCEL_ENV: 'preview', VITE_CHIPIN_ENV: 'prod' }, /must be "dev" for a Vercel preview/],
        [{ VERCEL_ENV: 'production' }, /required for a Vercel production build/],
        [{ VERCEL_ENV: 'other' }, /Unsupported Vercel environment/],
        [{ VITE_CHIPIN_ENV: 'stage' }, /Unsupported ChipIn environment/],
    ])('refuses %j', (env, message) => {
        expect(() => resolveSentryBuildConfig(env, false)).toThrow(message);
    });

    test('a local or CI build has Sentry off', () => {
        expect(resolveSentryBuildConfig({}, false)).toEqual({
            enabled: false,
            environment: 'local',
        });
        expect(resolveSentryBuildConfig({ CI: 'true' }, true)).toEqual({
            enabled: false,
            environment: 'ci',
        });
    });

    test('a tagged Vercel production build uploads with its token', () => {
        const env = {
            VERCEL: '1',
            VERCEL_ENV: 'production',
            VITE_CHIPIN_ENV: 'prod',
            SENTRY_AUTH_TOKEN: 'token',
            SENTRY_ORG: 'org',
            SENTRY_PROJECT: 'project',
        };
        const config = resolveSentryBuildConfig(env, true);

        expect(resolveSentryUploadConfig(env, config, true)).toEqual({
            authToken: 'token',
            org: 'org',
            project: 'project',
        });
        expect(resolveSentryUploadConfig(env, config, false)).toBeNull();
        expect(resolveWorkersSourcemaps(env, config, true)).toBe(false);
    });

    test('the Vercel config is the same as before', () => {
        vi.stubEnv('VERCEL', '1');
        vi.stubEnv('VERCEL_ENV', 'preview');
        vi.stubEnv('VITE_CHIPIN_ENV', 'dev');
        vi.stubEnv('CHIPIN_DEPLOY_TARGET', '');

        const config = resolveConfig();

        expect(config.define?.['import.meta.env.VITE_SENTRY_ENVIRONMENT']).toBe('"preview"');
        expect(config.define?.['import.meta.env.VITE_SENTRY_ENABLED']).toBe('true');
        expect(config.build?.sourcemap).toBe(false);
        expect(pluginNames(config.plugins)).not.toContain('sentry-vite-plugin');
    });
});

describe('Sentry build config of a Workers build (CHIPIN_DEPLOY_TARGET)', () => {
    test.each([
        ['preview', 'dev', { enabled: true, environment: 'preview' }],
        ['development', 'dev', { enabled: true, environment: 'development' }],
    ])('%s with VITE_CHIPIN_ENV=%s', (target, chipInEnv, expected) => {
        expect(
            resolveSentryBuildConfig(
                { CHIPIN_DEPLOY_TARGET: target, VITE_CHIPIN_ENV: chipInEnv },
                false,
            ),
        ).toEqual(expected);
    });

    test('production with VITE_CHIPIN_ENV=prod and a release tag', () => {
        expect(
            resolveSentryBuildConfig(
                { CHIPIN_DEPLOY_TARGET: 'production', VITE_CHIPIN_ENV: 'prod' },
                true,
            ),
        ).toEqual({ enabled: true, environment: 'production' });
    });

    test.each([
        [{ CHIPIN_DEPLOY_TARGET: 'production', VITE_CHIPIN_ENV: 'dev' }, true, /must be "prod"/],
        [{ CHIPIN_DEPLOY_TARGET: 'production' }, true, /must be "prod"/],
        [{ CHIPIN_DEPLOY_TARGET: 'production', VITE_CHIPIN_ENV: 'prod' }, false, /release tag/],
        [{ CHIPIN_DEPLOY_TARGET: 'preview', VITE_CHIPIN_ENV: 'prod' }, true, /must be "dev"/],
        [{ CHIPIN_DEPLOY_TARGET: 'development' }, true, /must be "dev"/],
        [{ CHIPIN_DEPLOY_TARGET: 'staging', VITE_CHIPIN_ENV: 'dev' }, true, /Unsupported/],
        [
            { CHIPIN_DEPLOY_TARGET: 'preview', VITE_CHIPIN_ENV: 'dev', VERCEL_ENV: 'preview' },
            true,
            /Vercel/,
        ],
        [{ CHIPIN_DEPLOY_TARGET: 'preview', VITE_CHIPIN_ENV: 'dev', VERCEL: '1' }, true, /Vercel/],
    ])('refuses %j (tagged: %s)', (env, isRelease, message) => {
        expect(() => resolveSentryBuildConfig(env, isRelease)).toThrow(message);
    });

    test('the tagged production build emits source maps and uploads nothing', () => {
        const env = { CHIPIN_DEPLOY_TARGET: 'production', VITE_CHIPIN_ENV: 'prod' };
        const config = resolveSentryBuildConfig(env, true);

        expect(resolveSentryUploadConfig(env, config, true)).toBeNull();
        expect(resolveWorkersSourcemaps(env, config, true)).toBe(true);
    });

    test('the production build refuses a Sentry token in its environment', () => {
        const env = {
            CHIPIN_DEPLOY_TARGET: 'production',
            VITE_CHIPIN_ENV: 'prod',
            SENTRY_AUTH_TOKEN: 'token',
        };
        const config = resolveSentryBuildConfig(env, true);

        expect(() => resolveWorkersSourcemaps(env, config, true)).toThrow(/SENTRY_AUTH_TOKEN/);
    });

    test.each(['preview', 'development'])('a %s build emits no source maps', target => {
        const env = { CHIPIN_DEPLOY_TARGET: target, VITE_CHIPIN_ENV: 'dev' };

        expect(resolveWorkersSourcemaps(env, resolveSentryBuildConfig(env, true), true)).toBe(
            false,
        );
    });

    test('a preview build reports Sentry preview and writes _headers', () => {
        vi.stubEnv('CHIPIN_DEPLOY_TARGET', 'preview');
        vi.stubEnv('VITE_CHIPIN_ENV', 'dev');
        vi.stubEnv('VERCEL', '');
        vi.stubEnv('VERCEL_ENV', undefined);

        const config = resolveConfig();

        expect(config.define?.['import.meta.env.VITE_SENTRY_ENVIRONMENT']).toBe('"preview"');
        expect(config.build?.sourcemap).toBe(false);
        expect(pluginNames(config.plugins)).toContain('chipin-workers-headers');
    });
});
