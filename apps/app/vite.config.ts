import { sentryVitePlugin } from '@sentry/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import svgr from 'vite-plugin-svgr';

import { resolveAppVersionInfo } from '../../scripts/version-resolver.mjs';

import { type DeployTarget, parseDeployTarget } from './cloudflare/deployTarget.ts';
import { workersHeadersPlugin } from './cloudflare/headers.ts';
import { buildPwaOptions } from './pwa.config.ts';
import { brandPlugin, themeInitPlugin } from './scripts/brand-plugin.ts';
import {
    SENTRY_UPLOAD_SOURCEMAPS,
    shouldEmitWorkersSourcemaps,
    shouldUploadSourcemaps,
} from './scripts/sentry-sourcemaps.ts';

// https://vite.dev/config/

type SentryEnvironment = 'ci' | 'development' | 'local' | 'preview' | 'production';

interface SentryBuildConfig {
    enabled: boolean;
    environment: SentryEnvironment;
}

interface SentryUploadConfig {
    authToken: string;
    org: string;
    project: string;
}

/**
 * Sentry of a Workers deploy build (`CHIPIN_DEPLOY_TARGET`, docs/architecture/workers-release-flow.md
 * §4): `VITE_CHIPIN_ENV` is required, `production` only with `prod` and a release tag, the others
 * only with `dev`. The Vercel rules below stay unchanged until the Vercel removal (PR 6).
 */
const resolveWorkersSentryBuildConfig = (
    deployTarget: DeployTarget,
    chipInEnvironment: string | undefined,
    isRelease: boolean,
): SentryBuildConfig => {
    if (deployTarget === 'production') {
        if (chipInEnvironment !== 'prod') {
            throw new Error('VITE_CHIPIN_ENV must be "prod" for CHIPIN_DEPLOY_TARGET=production');
        }
        if (!isRelease) {
            throw new Error('CHIPIN_DEPLOY_TARGET=production requires a release tag on the commit');
        }

        return { enabled: true, environment: 'production' };
    }

    if (chipInEnvironment !== 'dev') {
        throw new Error(`VITE_CHIPIN_ENV must be "dev" for CHIPIN_DEPLOY_TARGET=${deployTarget}`);
    }

    return { enabled: true, environment: deployTarget };
};

export const resolveSentryBuildConfig = (
    env: Record<string, string>,
    isRelease: boolean,
): SentryBuildConfig => {
    const chipInEnvironment = env.VITE_CHIPIN_ENV;
    const vercelEnvironment = env.VERCEL_ENV;
    const deployTarget = parseDeployTarget(env.CHIPIN_DEPLOY_TARGET);

    if (
        chipInEnvironment !== undefined &&
        chipInEnvironment !== 'dev' &&
        chipInEnvironment !== 'prod'
    ) {
        throw new Error(`Unsupported ChipIn environment: ${chipInEnvironment}`);
    }

    if (deployTarget !== undefined) {
        // A Workers build is never a Vercel build: one platform decides, not both.
        if (vercelEnvironment !== undefined || env.VERCEL === '1') {
            throw new Error('CHIPIN_DEPLOY_TARGET must not be set in a Vercel build');
        }

        return resolveWorkersSentryBuildConfig(deployTarget, chipInEnvironment, isRelease);
    }

    if (vercelEnvironment === 'preview') {
        if (chipInEnvironment !== 'dev') {
            throw new Error('VITE_CHIPIN_ENV must be "dev" for a Vercel preview build');
        }

        return { enabled: true, environment: 'preview' };
    }

    if (vercelEnvironment === 'development') {
        return { enabled: false, environment: 'development' };
    }

    if (vercelEnvironment === 'production') {
        if (chipInEnvironment === 'prod') {
            return { enabled: true, environment: 'production' };
        }

        if (chipInEnvironment === 'dev') {
            return { enabled: true, environment: 'development' };
        }

        throw new Error('VITE_CHIPIN_ENV is required for a Vercel production build');
    }

    if (vercelEnvironment !== undefined) {
        throw new Error(`Unsupported Vercel environment: ${vercelEnvironment}`);
    }

    return {
        enabled: false,
        environment: env.CI === 'true' ? 'ci' : 'local',
    };
};

export const resolveSentryUploadConfig = (
    env: Record<string, string>,
    sentryBuildConfig: SentryBuildConfig,
    isRelease: boolean,
): SentryUploadConfig | null => {
    // Only Vercel production builds upload; preview builds skip it even when SENTRY_AUTH_TOKEN is set (#575).
    // Only a build of a commit with a release tag vX.Y.Z creates a Sentry release and uploads source maps;
    // the first, pre-tag Production build stays untagged and uploads nothing (ChipIn-one/.github#172).
    if (!shouldUploadSourcemaps(env) || !sentryBuildConfig.enabled || !isRelease) {
        return null;
    }

    const authToken = env.SENTRY_AUTH_TOKEN;
    const org = env.SENTRY_ORG;
    const project = env.SENTRY_PROJECT;

    if (!authToken || !org || !project) {
        throw new Error(
            'Sentry source map upload requires SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT',
        );
    }

    return {
        authToken,
        org,
        project,
    };
};

/**
 * The tagged Workers production build (release.yml, spec §6.2 and §8): hidden source maps with
 * Sentry debug IDs, uploaded by the separate `sentry` job, never by the build. The build job holds
 * no Sentry token; a token in its environment is refused, so the plugin cannot upload from it.
 */
export const resolveWorkersSourcemaps = (
    env: Record<string, string>,
    sentryBuildConfig: SentryBuildConfig,
    isRelease: boolean,
): boolean => {
    if (!shouldEmitWorkersSourcemaps(env, isRelease) || !sentryBuildConfig.enabled) {
        return false;
    }

    if (env.SENTRY_AUTH_TOKEN) {
        throw new Error(
            'The Workers production build uploads no source maps: SENTRY_AUTH_TOKEN must not be set',
        );
    }

    return true;
};

const appVersionInfo = resolveAppVersionInfo();
const appVersion = appVersionInfo.version;

export default defineConfig(({ command, mode }) => {
    const buildEnvironment = loadEnv(mode, '.', '');
    const pwaAppName = buildEnvironment.VITE_CHIPIN_ENV === 'dev' ? 'ChipIn DEV' : 'ChipIn';
    const deployTarget = parseDeployTarget(buildEnvironment.CHIPIN_DEPLOY_TARGET);
    const sentryBuildConfig = resolveSentryBuildConfig(buildEnvironment, appVersionInfo.isRelease);
    const sentryUploadConfig = resolveSentryUploadConfig(
        buildEnvironment,
        sentryBuildConfig,
        appVersionInfo.isRelease,
    );
    const workersSourcemaps = resolveWorkersSourcemaps(
        buildEnvironment,
        sentryBuildConfig,
        appVersionInfo.isRelease,
    );
    const apiProxy = {
        '/api': {
            target: 'https://api-dev.chipin.one',
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/api/, ''),
        },
    };

    return {
        // e2e (#1274): the second dev server next to the first gets its own dependency cache, so the two
        // never rewrite each other's optimized deps (`playwright.config.ts`). Unset: Vite's default.
        cacheDir: process.env.CHIPIN_VITE_CACHE_DIR || undefined,
        // The app is served from the host root (spec 04 §2.11: `buildBase` and the SW scope are `/`).
        base: '/',
        define: {
            __APP_VERSION__: JSON.stringify(appVersion),
            'import.meta.env.VITE_SENTRY_ENABLED': JSON.stringify(sentryBuildConfig.enabled),
            'import.meta.env.VITE_SENTRY_ENVIRONMENT': JSON.stringify(
                sentryBuildConfig.environment,
            ),
        },
        // CSS Modules (spec 05 §3): readable class names in dev, short hashes in the build.
        css: {
            modules: {
                localsConvention: 'camelCaseOnly',
                generateScopedName: command === 'serve' ? '[name]__[local]' : '[hash:base64:6]',
            },
        },
        // Aliases come from tsconfig.app.json `paths` (Vite 8 native resolution).
        resolve: {
            tsconfigPaths: true,
        },
        plugins: [
            svgr(),
            react(),
            // favicon.svg from @chipin/tokens at /favicon.svg, <meta name="theme-color"> light/dark (05-2b, #1092).
            brandPlugin(),
            VitePWA(buildPwaOptions({ appName: pwaAppName })),
            ...(sentryUploadConfig
                ? [
                      sentryVitePlugin({
                          authToken: sentryUploadConfig.authToken,
                          org: sentryUploadConfig.org,
                          project: sentryUploadConfig.project,
                          telemetry: false,
                          release: {
                              name: appVersion,
                              inject: false,
                              create: true,
                              finalize: true,
                              setCommits: false,
                          },
                          sourcemaps: SENTRY_UPLOAD_SOURCEMAPS,
                      }),
                  ]
                : []),
            ...(workersSourcemaps
                ? [
                      // Debug IDs only: no auth token, no release, no upload (spec §8).
                      sentryVitePlugin({
                          telemetry: false,
                          release: {
                              name: appVersion,
                              inject: false,
                              create: false,
                              finalize: false,
                              setCommits: false,
                          },
                          sourcemaps: {
                              assets: './dist/**',
                              ignore: ['**/node_modules/**', './dist/assets/rolldown-runtime-*.js'],
                              // Keep the hidden maps in dist for the release job; explicit so a
                              // changed default in a later plugin major cannot drop them (#1261).
                              delete: false,
                          },
                      }),
                  ]
                : []),
            // `dist/_headers` of a Workers deploy build; nothing without a target (spec §3).
            workersHeadersPlugin(deployTarget),
            // The anti-FOUC theme script becomes the first element of `<head>` in index.html: its hook
            // runs late (`order: 'post'`), and no hook after it prepends to `<head>`.
            themeInitPlugin(),
        ],

        server: {
            proxy: apiProxy,
        },
        preview: {
            proxy: apiProxy,
        },

        build: {
            // Emit hidden source maps only for the Sentry upload, which keeps them out of dist,
            // or for the tagged Workers production build, whose release job moves them out of dist.
            sourcemap: sentryUploadConfig || workersSourcemaps ? 'hidden' : false,
            rolldownOptions: {
                input: 'index.html',
                output: {
                    // Keep long-lived framework dependencies cacheable here.
                    // Application areas are split by route/modal dynamic imports instead of
                    // forced manual groups so navigation does not download unrelated features.
                    codeSplitting: {
                        groups: [
                            {
                                name: 'vendor-react',
                                test: /node_modules[\\/](?:react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
                            },
                            {
                                name: 'vendor-radix',
                                test: /node_modules[\\/]@radix-ui[\\/]themes[\\/]/,
                            },
                            {
                                name: 'vendor-sentry',
                                test: /node_modules[\\/]@sentry[\\/]react[\\/]/,
                            },
                            {
                                name: 'vendor-i18n',
                                test: /node_modules[\\/](?:i18next|react-i18next)[\\/]/,
                            },
                            {
                                name: 'vendor-misc',
                                test: /node_modules[\\/](?:axios|zustand)[\\/]/,
                            },
                        ],
                    },
                },
            },
        },
    };
});
