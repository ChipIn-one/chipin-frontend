import { describe, expect, it } from 'vitest';

import { createCloudflareRead, variablesFromEnv } from './workers-production-context.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 and §11: the CI workflows read Cloudflare with
// CLOUDFLARE_API_TOKEN_READ only, through GET requests; no wrangler, so nothing can move traffic (D7).

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const TOKEN = 'read-token-0123456789abcdef';
const deployment = (id, createdOn) => ({
    id: `00000000-0000-4000-8000-00000000000${id}`,
    created_on: createdOn,
    author_email: 'owner@example.com',
    versions: [{ version_id: `00000000-0000-4000-8000-00000000010${id}`, percentage: 100 }],
});

const fakeFetch = (answers, calls) => async (url, init) => {
    calls.push({ url, init });
    const path = new URL(url).pathname.split('/').at(-1);
    const answer = answers[path];
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
};

describe('createCloudflareRead', () => {
    it('lists deployments oldest first, takes the newest as active and reads the settings, with GET only', async () => {
        const calls = [];
        const client = createCloudflareRead({
            fetchImpl: fakeFetch(
                {
                    deployments: {
                        body: {
                            success: true,
                            result: {
                                deployments: [
                                    deployment(2, '2026-12-11T10:00:00Z'),
                                    deployment(1, '2026-12-10T10:00:00Z'),
                                ],
                            },
                        },
                    },
                    subdomain: {
                        body: { success: true, result: { enabled: false, previews_enabled: true } },
                    },
                },
                calls,
            ),
            token: TOKEN,
            accountId: ACCOUNT,
        });
        const list = await client.deployments('chipin-app');
        expect(list.map(entry => entry.id.at(-1))).toEqual(['1', '2']);
        expect((await client.status('chipin-app')).id.at(-1)).toBe('2');
        expect(await client.settings('chipin-www')).toEqual({
            workersDev: false,
            previewUrls: true,
        });
        for (const { url, init } of calls) {
            expect(url).toMatch(
                /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[0-9a-f]{32}\/workers\/scripts\/chipin-(?:app|www)\/(?:deployments|subdomain)$/u,
            );
            expect(init.method ?? 'GET').toBe('GET');
            expect(init.body).toBeUndefined();
            expect(init.headers).toEqual({
                Authorization: `Bearer ${TOKEN}`,
                Accept: 'application/json',
            });
        }
    });

    it('refuses a Worker that is not a prod Worker and keeps the token out of errors', async () => {
        const calls = [];
        const client = createCloudflareRead({
            fetchImpl: fakeFetch({ deployments: { status: 403, body: { success: false } } }, calls),
            token: TOKEN,
            accountId: ACCOUNT,
        });
        await expect(client.deployments('chipin-app-dev')).rejects.toThrow(/not a prod Worker/u);
        const error = await client.deployments('chipin-site').catch(caught => caught);
        expect(error.message).toMatch(/HTTP 403/u);
        expect(error.message).not.toContain(TOKEN);
        expect(() =>
            createCloudflareRead({ fetchImpl: fetch, token: '', accountId: ACCOUNT }),
        ).toThrow(/CLOUDFLARE_API_TOKEN_READ/u);
    });
});

describe('variablesFromEnv', () => {
    it('treats an empty vars value as unset', () => {
        expect(
            variablesFromEnv({ WORKERS_DRIFT_BASELINE: '', WORKERS_DRIFT_REANCHOR: '{}' }),
        ).toEqual({
            WORKERS_DRIFT_BASELINE: null,
            WORKERS_DRIFT_REANCHOR: '{}',
        });
    });
});
