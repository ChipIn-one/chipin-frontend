// Host classes of the app Workers (docs/architecture/workers-release-flow.md §3). The Worker maps
// the request host to one class and answers anything else with 404 (fail closed). What differs per
// host (API upstream, `Origin` rewrite, headers) follows the class in code, never a variable.
// The site Workers have the same rules in apps/site/cloudflare/hostClass.ts.

import type { DeployTarget } from './deployTarget';

export const HOST_CLASSES = ['prod', 'dev', 'preview'] as const;

export type HostClass = (typeof HOST_CLASSES)[number];

/**
 * The account's `workers.dev` subdomain (`<sub>`), a committed constant, not a variable. The owner
 * reads it from the zone account (spec §11, owner step 3). Until it is set, no `workers.dev` host
 * matches the preview class (fail closed).
 */
export const WORKERS_DEV_SUBDOMAIN = '';

/**
 * Temporary smoke host of the rehearsal and the cut-over (spec §9.1, §9.2). PR 5b removes it after
 * the cut-over session; the removal takes effect with the next tag.
 */
export const CUTOVER_HOSTS: readonly string[] = ['app-cutover.chipin.one'];

export const PROD_HOSTS: readonly string[] = ['app.chipin.one', ...CUTOVER_HOSTS];
export const DEV_HOSTS: readonly string[] = ['app-dev.chipin.one'];
/** The fixed preview host (spec §5.3), allowlisted on staging OAuth and CORS. */
export const PREVIEW_HOST = 'app-preview.chipin.one';
/** The preview Worker; its version and alias hosts are `<label>-chipin-app-preview.<sub>.workers.dev`. */
export const PREVIEW_WORKER = 'chipin-app-preview';

/** The Sentry/headers target each class serves (the `_headers` generator, spec §3). */
export const DEPLOY_TARGET_OF_CLASS: Readonly<Record<HostClass, DeployTarget>> = {
    prod: 'production',
    dev: 'development',
    preview: 'preview',
};

const DNS_LABEL = /^[a-z0-9-]+$/;

/**
 * `^[a-z0-9-]+-<worker>\.<sub>\.workers\.dev$`: one label before the Worker name, no dots. Null
 * when the subdomain is not a single DNS label (unset), so nothing matches.
 */
export const previewHostPattern = (worker: string, subdomain: string): RegExp | null =>
    DNS_LABEL.test(worker) && DNS_LABEL.test(subdomain)
        ? new RegExp(`^[a-z0-9-]+-${worker}\\.${subdomain}\\.workers\\.dev$`)
        : null;

/** The host lowercased, its port stripped. */
export const normalizeHost = (host: string): string => host.toLowerCase().replace(/:\d*$/, '');

/** The class of a request host, or null for any other host. */
export const classifyHost = (
    host: string,
    subdomain: string = WORKERS_DEV_SUBDOMAIN,
): HostClass | null => {
    const name = normalizeHost(host);

    if (PROD_HOSTS.includes(name)) {
        return 'prod';
    }
    if (DEV_HOSTS.includes(name)) {
        return 'dev';
    }
    if (name === PREVIEW_HOST || previewHostPattern(PREVIEW_WORKER, subdomain)?.test(name)) {
        return 'preview';
    }
    return null;
};

/** The class a Worker accepts (`WORKER_HOST_CLASS` of its Wrangler environment), or null. */
export const parseHostClass = (value: string | undefined): HostClass | null =>
    HOST_CLASSES.find(candidate => candidate === value) ?? null;
