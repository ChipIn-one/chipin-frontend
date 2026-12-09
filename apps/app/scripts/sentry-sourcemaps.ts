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
