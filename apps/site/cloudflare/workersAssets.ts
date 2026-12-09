// Writes `dist/_headers` and `dist/_redirects` in a Workers deploy build of the site
// (docs/architecture/workers-release-flow.md §3). Without a target (local, CI and every Vercel build)
// it writes nothing, so the Vercel output stays as it is.

import { writeFile } from 'node:fs/promises';

import type { AstroIntegration } from 'astro';

import type { DeployTarget } from './deployTarget';
import { renderHeadersFile, renderRedirectsFile } from './headers';

export const workersAssets = (target: DeployTarget | undefined): AstroIntegration => ({
    name: 'chipin-workers-assets',
    hooks: {
        'astro:build:done': async ({ dir }) => {
            if (target === undefined) {
                return;
            }
            await writeFile(new URL('_headers', dir), renderHeadersFile(target));
            await writeFile(new URL('_redirects', dir), renderRedirectsFile());
        },
    },
});
