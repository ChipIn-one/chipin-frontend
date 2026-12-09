// `chipin-www` (docs/architecture/workers-release-flow.md §7): answers every request on
// `www.chipin.one` (and the temporary `www-cutover.chipin.one`) with a 301 to `https://chipin.one`
// plus the same path and query, with the site's HSTS header, as the `www` rule of
// `apps/site/vercel.json` does today. A separate Worker without assets: on `chipin-site` the static
// assets would be served before any code and `www` would serve duplicate pages. Any other host, or
// a Worker without the `prod` class, answers 404 (fail closed).

import { BASE_SECURITY_HEADERS, securityHeaders } from './headers';
import { classifyHost, parseHostClass, WORKERS_DEV_SUBDOMAIN, WWW_HOSTS } from './hostClass';

export interface Env {
    /** `prod` for `chipin-www`; the non-prod top level of wrangler.www.jsonc serves nothing. */
    WORKER_HOST_CLASS?: string;
}

export const APEX_ORIGIN = 'https://chipin.one';

const HSTS = BASE_SECURITY_HEADERS.find(([name]) => name === 'Strict-Transport-Security');

/** The redirect target: the apex origin, then the path and query of the request. */
export const apexLocation = (url: URL): string => `${APEX_ORIGIN}${url.pathname}${url.search}`;

export const handleRequest = (
    request: Request,
    env: Env,
    subdomain: string = WORKERS_DEV_SUBDOMAIN,
): Response => {
    const url = new URL(request.url);
    const hostClass = classifyHost(url.host, WWW_HOSTS, subdomain);

    if (
        hostClass !== 'prod' ||
        hostClass !== parseHostClass(env.WORKER_HOST_CLASS) ||
        HSTS === undefined
    ) {
        const notFound = new Response('Not Found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });

        for (const [name, value] of securityHeaders(undefined)) {
            notFound.headers.set(name, value);
        }
        return notFound;
    }
    return new Response(null, {
        status: 301,
        headers: { Location: apexLocation(url), [HSTS[0]]: HSTS[1] },
    });
};

// The Workers module format needs a default export with `fetch`.
// eslint-disable-next-line import-x/no-default-export
export default {
    fetch: (request: Request, env: Env): Response => handleRequest(request, env),
};
