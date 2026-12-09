// Host classes of the site Workers and of `chipin-www` (docs/architecture/workers-release-flow.md
// §3). The Worker maps the request host to one class and answers anything else with 404 (fail
// closed). What differs per host (the `/api/stats` upstream, headers) follows the class in code,
// never a variable. The app Workers have the same rules in apps/app/cloudflare/hostClass.ts.

import type { DeployTarget } from './deployTarget';

export const HOST_CLASSES = ['prod', 'dev', 'preview'] as const;

export type HostClass = (typeof HOST_CLASSES)[number];

/**
 * The account's `workers.dev` subdomain (`<sub>`), a committed constant, not a variable; the same
 * value as in apps/app/cloudflare/hostClass.ts (hostClass.test.ts compares them). Until the owner
 * sets it (spec §11, owner step 3), no `workers.dev` host matches the preview class (fail closed).
 */
export const WORKERS_DEV_SUBDOMAIN = '';

export interface HostTable {
    prod: readonly string[];
    dev: readonly string[];
    /** Fixed preview hosts. */
    preview: readonly string[];
    /** The preview Worker whose version and alias hosts are `<label>-<worker>.<sub>.workers.dev`. */
    previewWorker: string | null;
}

/**
 * Temporary smoke hosts of the rehearsal and the cut-over (spec §9.1, §9.2). PR 5b removes them
 * after the cut-over session; the removal takes effect with the next tag.
 */
export const SITE_CUTOVER_HOSTS: readonly string[] = ['site-cutover.chipin.one'];
export const WWW_CUTOVER_HOSTS: readonly string[] = ['www-cutover.chipin.one'];

/** `chipin-site`, `chipin-site-dev`, `chipin-site-preview` (version preview URLs only). */
export const SITE_HOSTS: HostTable = {
    prod: ['chipin.one', ...SITE_CUTOVER_HOSTS],
    dev: ['dev.chipin.one', 'site-dev.chipin.one'],
    preview: [],
    previewWorker: 'chipin-site-preview',
};

/** `chipin-www`: the `www` → apex redirect (spec §7). Prod only. */
export const WWW_HOSTS: HostTable = {
    prod: ['www.chipin.one', ...WWW_CUTOVER_HOSTS],
    dev: [],
    preview: [],
    previewWorker: null,
};

/** The headers target each class serves (the `_headers` generator, spec §3). */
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

/** The class of a request host in a Worker's table, or null for any other host. */
export const classifyHost = (
    host: string,
    table: HostTable,
    subdomain: string = WORKERS_DEV_SUBDOMAIN,
): HostClass | null => {
    const name = normalizeHost(host);

    if (table.prod.includes(name)) {
        return 'prod';
    }
    if (table.dev.includes(name)) {
        return 'dev';
    }
    if (table.preview.includes(name)) {
        return 'preview';
    }
    if (
        table.previewWorker !== null &&
        previewHostPattern(table.previewWorker, subdomain)?.test(name)
    ) {
        return 'preview';
    }
    return null;
};

/** The class a Worker accepts (`WORKER_HOST_CLASS` of its Wrangler environment), or null. */
export const parseHostClass = (value: string | undefined): HostClass | null =>
    HOST_CLASSES.find(candidate => candidate === value) ?? null;
