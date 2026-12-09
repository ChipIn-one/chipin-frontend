import type { SentryVitePluginOptions } from '@sentry/vite-plugin';

// Source maps are uploaded to Sentry only from Vercel production builds (#575).
// Promote to Production rebuilds the chosen master commit with VERCEL_ENV=production,
// so preview, local and CI builds skip the upload and do not emit source maps at all.
export const shouldUploadSourcemaps = (env: Record<string, string | undefined>): boolean =>
    env.VERCEL === '1' && env.VERCEL_ENV === 'production';

// Workers (docs/architecture/workers-release-flow.md §8): only the tagged production build of
// release.yml (`CHIPIN_DEPLOY_TARGET=production` plus the release tag) emits hidden source maps;
// its `sentry` job uploads them, the build itself never does. Never in a Vercel build, whose rule
// above stays unchanged during the dual run (PR 4 to PR 6).
export const shouldEmitWorkersSourcemaps = (
    env: Record<string, string | undefined>,
    isRelease: boolean,
): boolean => env.VERCEL !== '1' && env.CHIPIN_DEPLOY_TARGET === 'production' && isRelease;

// `sourcemaps` of the uploading Sentry plugin (Vercel production with a release tag, #575).
// `delete: true` (#1261) replaces the deprecated `filesToDeleteAfterUpload: './dist/**/*.map'`:
// with the hidden source maps of `build.sourcemap` the plugin uploads the maps and writes none of
// them to dist, also when the upload fails (@sentry/vite-plugin 11.24, removed option in 12).
// It covers only the maps of the bundle the plugin sees: a `.map` copied from `public/` or a
// service worker built with `workbox.sourcemap: true` would not be removed (none today).
export const SENTRY_UPLOAD_SOURCEMAPS = {
    assets: './dist/**',
    // Rolldown emits its tiny runtime helper chunk without a source map,
    // so Sentry cannot resolve a reference for it (#575).
    ignore: ['**/node_modules/**', './dist/assets/rolldown-runtime-*.js'],
    delete: true,
} satisfies NonNullable<SentryVitePluginOptions['sourcemaps']>;
