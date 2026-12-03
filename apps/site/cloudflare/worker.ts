// Cloudflare Workers pilot of the site (ChipIn-one/chipin-frontend#1054). Lives only on the branch
// `pilot/cf-dev-next`, which is never merged to master. The static pages (dist + `_headers` +
// `_redirects`) are served by Cloudflare directly; this Worker runs only for the paths in
// `wrangler.jsonc` `assets.run_worker_first` and for requests that match no asset and are not
// navigations. It covers the `apps/site/vercel.json` rules that `_headers`/`_redirects` cannot express:
// - `www.chipin.one` -> `https://chipin.one` 301 (a host condition; the pilot has no www host, and
//   in production it needs `run_worker_first: true` or a zone Redirect Rule, see the pilot report);
// - `/api/stats`: proxy to the dev API only (never prod), `private, no-store`;
// - the 301 locale redirects (in code: a `_redirects` splat would turn `/es//evil.example` into
//   the protocol-relative `//evil.example`);
// - `/join/:kind(group|friend)/:token{/}?` -> `/join/:kind` with the `/join/(.*)` headers;
// - `/ru` -> `/ru/` 301 and `/ru/` itself: html_handling `drop-trailing-slash` would 307 `/ru/` to
//   `/ru`, and `env.ASSETS.fetch` applies `_redirects` too, so both live here, not in `_redirects`.
// Cloudflare does not apply `_headers` to Worker responses, so every response here carries the
// `vercel.json` headers set in code. A host outside ALLOWED_HOSTS gets 404 (fail closed).

export interface AssetsBinding {
    fetch(request: Request): Promise<Response>;
}

export interface Env {
    ASSETS: AssetsBinding;
    /** Comma-separated hostnames this Worker answers, set at deploy (`--var`). Empty = none. */
    ALLOWED_HOSTS?: string;
}

/** The only upstream. The pilot never proxies to the production API. */
export const DEV_API_ORIGIN = 'https://api-dev.chipin.one';

export const WWW_HOST = 'www.chipin.one';
export const APEX_ORIGIN = 'https://chipin.one';

/** `apps/site/vercel.json` headers of `/(.*)`, byte for byte (worker.test.ts compares them). */
export const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
    [
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'sha256-RJMajugPYbN+lISmwXR5PoqA2k9KnK6a0Xwh/T8iAdQ=' 'sha256-csvYgt4QHyi37935f6OISh43lFcujwqd2YA+fdnDPOc=' 'sha256-xdaVP8y9P2Z9LYgdgUt3ML27hG5cT0wm6RPtSpX4EjQ='; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    ],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['X-Frame-Options', 'DENY'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'],
    ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload'],
];

/** The pilot is a dev host: `vercel.json` sets this on dev, site-dev and `*.vercel.app`. */
export const ROBOTS_HEADER = ['X-Robots-Tag', 'noindex, nofollow'] as const;

/** `vercel.json` `/join/(.*)` Referrer-Policy (its `X-Robots-Tag: noindex` loses to the dev-host rule). */
export const JOIN_REFERRER_POLICY = 'no-referrer';

/** `vercel.json` `/api/stats` Cache-Control; the Vercel-only header is dropped. */
export const STATS_CACHE_CONTROL = 'private, no-store';

// Same locale rule as the app (see apps/app/cloudflare/worker.ts).
const LOCALE_PATH = /^\/(?:es|pt-br|pt-pt|pt-BR|pt-PT)(?:\/(.*?))?\/?$/;

// `/join/:kind(group|friend)/:token{/}?` (one non-empty token segment) plus the bare page.
const JOIN_PATH = /^\/join\/(group|friend)(?:\/[^/]+)?\/?$/;

export const allowedHosts = (env: Env): ReadonlySet<string> =>
    new Set(
        (env.ALLOWED_HOSTS ?? '')
            .split(',')
            .map(host => host.trim().toLowerCase())
            .filter(host => host !== ''),
    );

interface HeaderOptions {
    cacheControl?: string;
    referrerPolicy?: string;
    status?: number;
}

/** A copy of `response` with the pilot headers set. */
const withHeaders = (response: Response, options: HeaderOptions = {}): Response => {
    const result = new Response(response.body, {
        status: options.status ?? response.status,
        statusText: options.status === undefined ? response.statusText : '',
        headers: response.headers,
    });

    for (const [name, value] of SECURITY_HEADERS) {
        result.headers.set(name, value);
    }
    result.headers.set(ROBOTS_HEADER[0], ROBOTS_HEADER[1]);
    if (options.referrerPolicy !== undefined) {
        result.headers.set('Referrer-Policy', options.referrerPolicy);
    }
    if (options.cacheControl !== undefined) {
        result.headers.set('Cache-Control', options.cacheControl);
    }
    return result;
};

const plainNotFound = (): Response =>
    withHeaders(
        new Response('Not Found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
    );

/** The 301 target of a locale path, or null when `vercel.json` would not redirect it. */
export const localeRedirectTarget = (url: URL): string | null => {
    const match = LOCALE_PATH.exec(url.pathname);

    if (!match) {
        return null;
    }
    const rest = match[1] ?? '';

    if (rest.startsWith('/')) {
        return null;
    }
    return `/${rest}${url.search}`;
};

const assetRequest = (request: Request, url: URL, pathname: string): Request =>
    new Request(new URL(pathname, url), { method: request.method, headers: request.headers });

/** The site's 404 page (not_found_handling `404-page`) with status 404. */
const notFoundPage = async (request: Request, url: URL, env: Env): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return plainNotFound();
    }
    const page = await env.ASSETS.fetch(assetRequest(request, url, url.pathname));

    // A 3xx of the asset binding (html_handling, `_redirects`) must not become a 404 that keeps
    // its Location.
    if (page.status >= 300 && page.status < 400) {
        return plainNotFound();
    }
    return withHeaders(page, { status: 404 });
};

const serveAsset = async (
    request: Request,
    url: URL,
    env: Env,
    pathname: string,
    options: HeaderOptions = {},
): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return plainNotFound();
    }
    const asset = await env.ASSETS.fetch(assetRequest(request, url, pathname));

    // 304: the request's If-None-Match matched (a browser revalidation). A redirect of the asset
    // binding passes through with its Location instead of becoming a 404.
    if (asset.ok || (asset.status >= 300 && asset.status < 400)) {
        return withHeaders(asset, options);
    }
    return notFoundPage(request, url, env);
};

const proxyStats = async (request: Request, url: URL): Promise<Response> => {
    const target = new URL(`${DEV_API_ORIGIN}/stats${url.search}`);
    const headers = new Headers(request.headers);

    headers.delete('host');
    headers.set('X-Forwarded-Host', url.host);
    headers.set('X-Forwarded-Proto', 'https');
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

    try {
        const upstream = await fetch(target, {
            method: request.method,
            headers,
            body: hasBody ? request.body : null,
            redirect: 'manual',
        });

        return withHeaders(upstream, { cacheControl: STATS_CACHE_CONTROL });
    } catch {
        return withHeaders(
            new Response('Bad Gateway', {
                status: 502,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            { cacheControl: STATS_CACHE_CONTROL },
        );
    }
};

export const handleRequest = async (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    if (host === WWW_HOST) {
        return new Response(null, {
            status: 301,
            headers: { Location: `${APEX_ORIGIN}${url.pathname}${url.search}` },
        });
    }
    if (!allowedHosts(env).has(host)) {
        return plainNotFound();
    }
    if (url.pathname === '/api/stats') {
        return proxyStats(request, url);
    }
    const redirectTarget = localeRedirectTarget(url);

    if (redirectTarget !== null) {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: redirectTarget } }),
        );
    }
    if (url.pathname === '/ru') {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: `/ru/${url.search}` } }),
        );
    }
    if (url.pathname === '/ru/') {
        return serveAsset(request, url, env, '/ru');
    }
    const join = JOIN_PATH.exec(url.pathname);

    if (join) {
        return serveAsset(request, url, env, `/join/${join[1]}`, {
            referrerPolicy: JOIN_REFERRER_POLICY,
        });
    }
    if (url.pathname.startsWith('/join/')) {
        const page = await notFoundPage(request, url, env);

        page.headers.set('Referrer-Policy', JOIN_REFERRER_POLICY);
        return page;
    }
    return notFoundPage(request, url, env);
};

// The Workers module format needs a default export with `fetch`.
// eslint-disable-next-line import-x/no-default-export
export default {
    fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env),
};
