// Smoke checks of the Cloudflare Workers pilot (ChipIn-one/chipin-frontend#1054, step 4), run by
// .github/workflows/pilot-cf-deploy.yml after the deploy. Compares the live headers with
// apps/app/vercel.json and apps/site/vercel.json byte for byte. Writes a Markdown table to stdout
// (and $GITHUB_STEP_SUMMARY when set); exits 1 when a check fails.
//
// Usage: node apps/app/cloudflare/smoke.mjs <app-origin> <site-origin>
import { appendFileSync, readFileSync } from 'node:fs';

const [appOrigin, siteOrigin] = process.argv.slice(2);
const ORIGIN = /^https:\/\/chipin-(app|site)-pilot\.[a-z0-9]+(?:-[a-z0-9]+)*\.workers\.dev$/;

if (!ORIGIN.test(appOrigin ?? '') || !ORIGIN.test(siteOrigin ?? '')) {
    console.error(
        'Usage: smoke.mjs https://chipin-app-pilot.<sub>.workers.dev https://chipin-site-pilot.<sub>.workers.dev',
    );
    process.exit(2);
}

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const unconditionalHeaders = (config, source) =>
    config.headers.find(rule => rule.source === source && !rule.has).headers;
const appSecurity = unconditionalHeaders(readJson('../vercel.json'), '/(.*)');
const siteSecurity = unconditionalHeaders(readJson('../../site/vercel.json'), '/(.*)');
const ROBOTS = 'noindex, nofollow';

const results = [];

const check = async (
    name,
    origin,
    path,
    { navigate = false, method = 'GET', headers: extraHeaders = {} } = {},
    expect,
) => {
    const started = performance.now();
    let response;

    try {
        response = await fetch(`${origin}${path}`, {
            method,
            redirect: 'manual',
            headers: {
                ...(navigate
                    ? {
                          'Sec-Fetch-Mode': 'navigate',
                          'Sec-Fetch-Dest': 'document',
                          Accept: 'text/html',
                      }
                    : {}),
                ...extraHeaders,
            },
        });
    } catch (error) {
        results.push({ name, path, ok: false, status: 'error', ms: 0, notes: [String(error)] });
        return;
    }
    const ms = Math.round(performance.now() - started);
    const body = method === 'HEAD' ? '' : await response.text();
    const notes = expect(response, body);

    results.push({ name, path, ok: notes.length === 0, status: response.status, ms, notes });
};

const expectStatus = (response, status) =>
    response.status === status ? [] : [`status ${response.status}, expected ${status}`];
const expectHeader = (response, name, value) => {
    const actual = response.headers.get(name);

    return actual === value
        ? []
        : [`${name}: ${JSON.stringify(actual)}, expected ${JSON.stringify(value)}`];
};
const expectSecurity = (response, security, overrides = {}) => [
    ...security.flatMap(({ key, value }) => expectHeader(response, key, overrides[key] ?? value)),
    ...expectHeader(response, 'X-Robots-Tag', ROBOTS),
];
const isShell = body => (body.includes('id="root"') ? [] : ['body is not the app shell']);

// App
await check('shell /', appOrigin, '/', { navigate: true }, (r, b) => [
    ...expectStatus(r, 200),
    ...isShell(b),
    ...expectSecurity(r, appSecurity),
]);
await check(
    'deep link (navigation, Worker fallback)',
    appOrigin,
    '/dashboard',
    { navigate: true },
    (r, b) => [...expectStatus(r, 200), ...isShell(b), ...expectSecurity(r, appSecurity)],
);
await check('deep link (fetch, Worker fallback)', appOrigin, '/groups/1/expenses', {}, (r, b) => [
    ...expectStatus(r, 200),
    ...isShell(b),
    ...expectSecurity(r, appSecurity),
]);
await check('missing asset', appOrigin, '/assets/does-not-exist.js', {}, r => [
    ...expectStatus(r, 404),
    ...expectSecurity(r, appSecurity),
]);
await check('missing file with extension', appOrigin, '/missing.png', {}, r => [
    ...expectStatus(r, 404),
    ...expectSecurity(r, appSecurity),
]);
await check(
    'missing asset (navigation)',
    appOrigin,
    '/assets/does-not-exist.js',
    { navigate: true },
    r => [...expectStatus(r, 404), ...expectSecurity(r, appSecurity)],
);
await check('assetlinks', appOrigin, '/.well-known/assetlinks.json', {}, (r, b) => [
    ...expectStatus(r, 200),
    ...expectHeader(r, 'Content-Type', 'application/json'),
    ...expectHeader(r, 'Cache-Control', 'public, max-age=3600'),
    ...(b.trim().startsWith('[') ? [] : ['body is not a JSON array']),
]);
await check('manifest', appOrigin, '/manifest.webmanifest', {}, r => [
    ...expectStatus(r, 200),
    ...expectHeader(r, 'Content-Type', 'application/manifest+json'),
    ...expectHeader(r, 'Cache-Control', 'public, max-age=3600, immutable'),
]);
await check('service worker', appOrigin, '/sw.js', {}, r => [
    ...expectStatus(r, 200),
    ...expectHeader(r, 'Cache-Control', 'no-cache'),
    ...expectSecurity(r, appSecurity),
]);
await check('locale redirect', appOrigin, '/es/groups/1?x=1', {}, r => [
    ...expectStatus(r, 301),
    ...expectHeader(r, 'Location', '/groups/1?x=1'),
    ...expectSecurity(r, appSecurity),
]);
await check('locale redirect, no protocol-relative target', appOrigin, '/es//example.com', {}, r =>
    (r.headers.get('Location') ?? '').startsWith('//') ? ['protocol-relative Location'] : [],
);
await check('/api via api-dev (unauthenticated)', appOrigin, '/api/users/self', {}, r => [
    ...expectStatus(r, 401),
    ...expectHeader(r, 'Cache-Control', 'private, no-store, max-age=0'),
    ...expectSecurity(r, appSecurity),
]);

// Site
await check('site /', siteOrigin, '/', { navigate: true }, r => [
    ...expectStatus(r, 200),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /ru/', siteOrigin, '/ru/', { navigate: true }, r => [
    ...expectStatus(r, 200),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /ru -> /ru/', siteOrigin, '/ru', {}, r => [
    ...expectStatus(r, 301),
    ...expectHeader(r, 'Location', '/ru/'),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /privacy', siteOrigin, '/privacy', { navigate: true }, r => [
    ...expectStatus(r, 200),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /privacy/ -> /privacy', siteOrigin, '/privacy/', {}, r => [
    ...expectStatus(r, 301),
    ...expectHeader(r, 'Location', '/privacy'),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /ru/privacy', siteOrigin, '/ru/privacy', { navigate: true }, r =>
    expectStatus(r, 200),
);
await check('site sitemap', siteOrigin, '/sitemap.xml', {}, r => [
    ...expectStatus(r, 302),
    ...expectHeader(r, 'Location', '/sitemap-index.xml'),
    ...expectSecurity(r, siteSecurity),
]);
await check('site /index.html', siteOrigin, '/index.html', {}, r => [
    ...expectStatus(r, 302),
    ...expectHeader(r, 'Location', '/'),
    ...expectSecurity(r, siteSecurity),
]);
await check('site locale redirect', siteOrigin, '/es/privacy', {}, r => [
    ...expectStatus(r, 301),
    ...expectHeader(r, 'Location', '/privacy'),
    ...expectSecurity(r, siteSecurity),
]);
await check(
    'site join rewrite',
    siteOrigin,
    '/join/group/pilot-fake-token',
    { navigate: true },
    (r, b) => [
        ...expectStatus(r, 200),
        ...expectSecurity(r, siteSecurity, { 'Referrer-Policy': 'no-referrer' }),
        ...(b.includes('pilot-fake-token') ? ['token rendered into the HTML'] : []),
    ],
);
await check(
    'site join friend',
    siteOrigin,
    '/join/friend/pilot-fake-token/',
    { navigate: true },
    r => expectStatus(r, 200),
);
await check('site /api/stats via api-dev', siteOrigin, '/api/stats', {}, r => [
    ...expectStatus(r, 200),
    ...expectHeader(r, 'Cache-Control', 'private, no-store'),
    ...expectSecurity(r, siteSecurity),
]);
await check('site missing page', siteOrigin, '/does-not-exist', { navigate: true }, r => [
    ...expectStatus(r, 404),
    ...expectSecurity(r, siteSecurity),
]);
await check(
    'site analytics script (off on the pilot)',
    siteOrigin,
    '/_vercel/insights/script.js',
    {},
    r => expectStatus(r, 404),
);

// Browser revalidation (R1 B1): a matching If-None-Match is a 304 (or 200), never a 404. The
// status is recorded in the notes so the summary shows whether a 304 was seen.
const revalidate = async (name, origin, path) => {
    const first = await fetch(`${origin}${path}`, { headers: { 'Sec-Fetch-Mode': 'navigate' } });
    const etag = first.headers.get('ETag');

    if (!etag) {
        results.push({ name, path, ok: false, status: first.status, ms: 0, notes: ['no ETag'] });
        return;
    }
    await check(name, origin, path, { navigate: true, headers: { 'If-None-Match': etag } }, r =>
        r.status === 304 || r.status === 200 ? [] : [`status ${r.status}, expected 304`],
    );
    const row = results.at(-1);

    if (row?.ok) {
        row.notes =
            row.status === 304 ? ['revalidated: 304'] : [`revalidated: ${row.status}, no 304`];
    }
};
await revalidate('app deep link revalidation', appOrigin, '/groups/1');
await revalidate('site join revalidation', siteOrigin, '/join/group/pilot-fake-token');
await revalidate('site /ru/ revalidation', siteOrigin, '/ru/');

const cell = text => String(text).replaceAll('|', '\\|');
const lines = [
    `### Pilot smoke: ${results.filter(r => r.ok).length}/${results.length} passed`,
    '',
    `App: ${appOrigin}  `,
    `Site: ${siteOrigin}`,
    '',
    '| Result | Check | Path | Status | ms | Notes |',
    '| --- | --- | --- | --- | --- | --- |',
    ...results.map(
        r =>
            `| ${r.ok ? 'PASS' : 'FAIL'} | ${cell(r.name)} | \`${cell(r.path)}\` | ${r.status} | ${r.ms} | ${cell(r.notes.join('; '))} |`,
    ),
];
const report = `${lines.join('\n')}\n`;

process.stdout.write(report);
if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
process.exit(results.every(r => r.ok) ? 0 : 1);
