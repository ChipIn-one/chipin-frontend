// @vitest-environment node
// apps/app/wrangler.jsonc has the environments of docs/architecture/workers-release-flow.md §3.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parseHostClass } from './hostClass';

/** JSONC with full-line `//` comments and trailing commas, as wrangler.jsonc is written. */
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
    vars?: Record<string, string>;
}

interface WranglerConfig extends WorkerConfig {
    env?: Record<string, WorkerConfig>;
}

const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const config = parseJsonc(text) as WranglerConfig;

const keysDeep = (value: unknown): string[] =>
    value !== null && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, child]) => [key, ...keysDeep(child)])
        : [];

describe('apps/app/wrangler.jsonc', () => {
    it('has comments only on their own lines (the parser of this test)', () => {
        expect(
            text.split('\n').filter(line => line.includes('//') && !line.trim().startsWith('//')),
        ).toEqual([]);
    });

    it('names a non-prod Worker at the top level (a call without --env never reaches prod)', () => {
        expect(config.name).toBe('chipin-app-dev');
        expect(config.vars).toEqual({ WORKER_HOST_CLASS: 'dev' });
        expect(config.workers_dev).toBe(false);
        expect(config.preview_urls).toBe(false);
        expect(config.main).toBe('cloudflare/worker.ts');
    });

    it.each([
        ['dev', 'chipin-app-dev', 'dev', false],
        ['preview', 'chipin-app-preview', 'preview', true],
        ['production', 'chipin-app', 'prod', false],
    ] as const)('env.%s is %s, host class %s', (envName, name, hostClass, onWorkersDev) => {
        const environment = config.env?.[envName];

        expect(environment?.name).toBe(name);
        expect(environment?.vars).toEqual({ WORKER_HOST_CLASS: hostClass });
        expect(parseHostClass(environment?.vars?.WORKER_HOST_CLASS)).toBe(hostClass);
        expect(environment?.workers_dev).toBe(onWorkersDev);
        expect(environment?.preview_urls).toBe(onWorkersDev);
    });

    it('defines exactly these environments, and the prod Worker only in env.production', () => {
        expect(Object.keys(config.env ?? {}).sort()).toEqual(['dev', 'preview', 'production']);
        const prodNames = [config, ...Object.values(config.env ?? {})].filter(
            worker => worker.name === 'chipin-app',
        );

        expect(prodNames).toEqual([config.env?.production]);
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
