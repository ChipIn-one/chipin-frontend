// `CHIPIN_DEPLOY_TARGET` (docs/architecture/workers-release-flow.md §4): what a Workers deploy
// build is for. Unset is a local or CI build. The Vercel builds never set it: their rules read
// `VERCEL` / `VERCEL_ENV` and stay as they are until the Vercel removal (PR 6). The same rule as
// apps/app/cloudflare/deployTarget.ts (deployTarget.test.ts keeps them equal).

export const DEPLOY_TARGETS = ['preview', 'development', 'production'] as const;

export type DeployTarget = (typeof DEPLOY_TARGETS)[number];

/** The validated target, or undefined when the variable is unset or empty. */
export const parseDeployTarget = (value: string | undefined): DeployTarget | undefined => {
    if (value === undefined || value === '') {
        return undefined;
    }
    const target = DEPLOY_TARGETS.find(candidate => candidate === value);

    if (target === undefined) {
        throw new Error(
            `Unsupported CHIPIN_DEPLOY_TARGET: ${value} (expected ${DEPLOY_TARGETS.join(', ')})`,
        );
    }
    return target;
};
