// apps/site/wrangler.jsonc and wrangler.www.jsonc have the environments of
// docs/architecture/workers-release-flow.md §3 and §7.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** JSONC with full-line `//` comments and trailing commas, as the Wrangler files are written. */
const parseJsonc = (text: string): unknown =>
    JSON.parse(
        text
            .split('\n')
            .filter(line => !line.trim().startsWith('//'))
            .join('\n')
            .replace(/,(\s*[}\]])/g, '$1'),
    );

interface WorkerConfig {
    name?: string;
    main?: string;
    workers_dev?: boolean;
    preview_urls?: boolean;
    assets?: unknown;
    vars?: Record<string, string>;
}

interface WranglerConfig extends WorkerConfig {
    env?: Record<string, WorkerConfig>;
}

/** [Wrangler environment, Worker name, host class, workers_dev and preview_urls]. */
type EnvRow = readonly [string, string, string, boolean];

const read = (file: string) => {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');

    return { text, config: parseJsonc(text) as WranglerConfig };
};

const keysDeep = (value: unknown): string[] =>
    value !== null && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, child]) => [key, ...keysDeep(child)])
        : [];

describe.each([
    {
        file: '../wrangler.jsonc',
        main: 'cloudflare/worker.ts',
        top: 'chipin-site-dev',
        prod: 'chipin-site',
        envs: [
            ['dev', 'chipin-site-dev', 'dev', false],
            ['preview', 'chipin-site-preview', 'preview', true],
            ['production', 'chipin-site', 'prod', false],
        ] satisfies EnvRow[],
    },
    {
        file: '../wrangler.www.jsonc',
        main: 'cloudflare/www-redirect.ts',
        top: 'chipin-www-dev',
        prod: 'chipin-www',
        envs: [['production', 'chipin-www', 'prod', false]] satisfies EnvRow[],
    },
])('apps/site/$file', ({ file, main, top, prod, envs }) => {
    const { text, config } = read(file);

    it('has comments only on their own lines (the parser of this test)', () => {
        expect(
            text.split('\n').filter(line => line.includes('//') && !line.trim().startsWith('//')),
        ).toEqual([]);
    });

    it('names a non-prod Worker at the top level (a call without --env never reaches prod)', () => {
        expect(config.name).toBe(top);
        expect(config.main).toBe(main);
        expect(config.vars).toEqual({ WORKER_HOST_CLASS: 'dev' });
        expect(config.workers_dev).toBe(false);
        expect(config.preview_urls).toBe(false);
    });

    it.each<EnvRow>(envs)(
        'env.%s is %s, host class %s',
        (envName, name, hostClass, onWorkersDev) => {
            const environment = config.env?.[envName];

            expect(environment?.name).toBe(name);
            expect(environment?.vars).toEqual({ WORKER_HOST_CLASS: hostClass });
            expect(environment?.workers_dev).toBe(onWorkersDev);
            expect(environment?.preview_urls).toBe(onWorkersDev);
        },
    );

    it('defines exactly these environments, and the prod Worker only in env.production', () => {
        expect(Object.keys(config.env ?? {}).sort()).toEqual(envs.map(([name]) => name).sort());
        expect(
            [config, ...Object.values(config.env ?? {})].filter(worker => worker.name === prod),
        ).toEqual([config.env?.production]);
    });

    it('declares no routes, Custom Domains or custom build', () => {
        const keys = keysDeep(config);

        for (const forbidden of [
            'route',
            'routes',
            'custom_domain',
            'build',
            'zone_id',
            'zone_name',
        ]) {
            expect(keys).not.toContain(forbidden);
        }
    });
});

describe('apps/site/wrangler.www.jsonc', () => {
    it('serves no assets (www would serve duplicate pages)', () => {
        expect(keysDeep(read('../wrangler.www.jsonc').config)).not.toContain('assets');
    });
});
