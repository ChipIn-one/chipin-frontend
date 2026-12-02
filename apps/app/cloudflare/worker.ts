// Cloudflare Workers pilot of the app (ChipIn-one/chipin-frontend#1054). Lives only on the branch
// `pilot/cf-dev-next`, which is never merged to master. The static assets (dist + `_headers`) are
// served by Cloudflare directly; this Worker runs only for the paths in `wrangler.jsonc`
// `assets.run_worker_first` and for requests that match no asset and are not navigations:
// - `/api` and `/api/*`: same-origin proxy to the dev API only (never prod), `no-store`;
// - the 301 locale redirects of `apps/app/vercel.json` (in code: a `_redirects` splat would turn
//   `/es//evil.example` into the protocol-relative `//evil.example`);
// - the SPA fallback of `vercel.json` for non-navigation requests, 404 for missing files.
// Cloudflare does not apply `_headers` to Worker responses, so every response here carries the
// `vercel.json` headers set in code. A host outside ALLOWED_HOSTS always gets 404 (fail closed).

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

/** `apps/app/vercel.json` headers of `/(.*)`, byte for byte (worker.test.ts compares them). */
export const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
    [
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob: https:; script-src 'self' 'sha256-csvYgt4QHyi37935f6OISh43lFcujwqd2YA+fdnDPOc='; style-src 'self' 'unsafe-inline'; font-src 'self' data:; manifest-src 'self'; worker-src 'self' blob:; connect-src 'self' https://*.sentry.io; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';",
    ],
    ['X-Frame-Options', 'DENY'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'],
    ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload'],
];

/** The pilot is a dev host: `vercel.json` sets this on app-dev and `*.vercel.app`. */
export const ROBOTS_HEADER = ['X-Robots-Tag', 'noindex, nofollow'] as const;

/** `vercel.json` `/api/:path*` Cache-Control; the Vercel-only CDN headers are dropped. */
export const API_CACHE_CONTROL = 'private, no-store, max-age=0';

// `vercel.json`: `/:locale(es|pt-br|pt-pt|pt-BR|pt-PT){/:path([^/\\\t\n\r].*?)}?{/}?` -> `/:path`.
// The URL parser has already turned `\` into `/` and removed tabs and newlines, so only a rest
// that starts with `/` is excluded (no redirect, as on Vercel).
const LOCALE_PATH = /^\/(?:es|pt-br|pt-pt|pt-BR|pt-PT)(?:\/(.*?))?\/?$/;

// `vercel.json` SPA catch-all: `/((?!api/|assets/|_vercel/|\.well-known/)(?!.*\.[^/]+$).*)`.
const SPA_PATH = /^\/(?!api\/|assets\/|_vercel\/|\.well-known\/)(?!.*\.[^/]+$).*$/;

export const allowedHosts = (env: Env): ReadonlySet<string> =>
    new Set(
        (env.ALLOWED_HOSTS ?? '')
            .split(',')
            .map(host => host.trim().toLowerCase())
            .filter(host => host !== ''),
    );

/** A copy of `response` with the pilot headers set (and Cache-Control when given). */
const withHeaders = (response: Response, cacheControl?: string): Response => {
    const result = new Response(response.body, response);

    for (const [name, value] of SECURITY_HEADERS) {
        result.headers.set(name, value);
    }
    result.headers.set(ROBOTS_HEADER[0], ROBOTS_HEADER[1]);
    if (cacheControl !== undefined) {
        result.headers.set('Cache-Control', cacheControl);
    }
    return result;
};

const notFound = (): Response =>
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

/** The dev API URL of an `/api` path: string concatenation, so `/api//host` stays on the origin. */
export const apiTarget = (url: URL): URL | null => {
    const rest = url.pathname.slice('/api'.length);
    const target = new URL(`${DEV_API_ORIGIN}${rest === '' ? '/' : rest}${url.search}`);

    return target.origin === DEV_API_ORIGIN ? target : null;
};

const proxyApi = async (request: Request, url: URL): Promise<Response> => {
    const target = apiTarget(url);

    if (target === null) {
        return notFound();
    }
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

        return withHeaders(upstream, API_CACHE_CONTROL);
    } catch {
        return withHeaders(
            new Response('Bad Gateway', {
                status: 502,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            API_CACHE_CONTROL,
        );
    }
};

const serveShell = async (request: Request, url: URL, env: Env): Promise<Response> => {
    // `/` and not `/index.html`: html_handling would answer `/index.html` with a redirect.
    const shell = await env.ASSETS.fetch(
        new Request(new URL('/', url), { method: request.method, headers: request.headers }),
    );

    // 304: the request's If-None-Match matched the shell (a browser revalidation), not a miss.
    return shell.ok || shell.status === 304 ? withHeaders(shell) : notFound();
};

export const handleRequest = async (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);

    if (!allowedHosts(env).has(url.hostname.toLowerCase())) {
        return notFound();
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        return proxyApi(request, url);
    }
    const redirectTarget = localeRedirectTarget(url);

    if (redirectTarget !== null) {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: redirectTarget } }),
        );
    }
    if ((request.method === 'GET' || request.method === 'HEAD') && SPA_PATH.test(url.pathname)) {
        return serveShell(request, url, env);
    }
    return notFound();
};

// The Workers module format needs a default export with `fetch`.
// eslint-disable-next-line import-x/no-default-export
export default {
    fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env),
};
