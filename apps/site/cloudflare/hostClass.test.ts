// Host classes of the site Workers and chipin-www (docs/architecture/workers-release-flow.md §3).
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    classifyHost,
    parseHostClass,
    previewHostPattern,
    SITE_HOSTS,
    WORKERS_DEV_SUBDOMAIN,
    WWW_HOSTS,
} from './hostClass';

const SUB = 'example';

const constantOf = (file: string, name: string): string | undefined =>
    new RegExp(`export const ${name}(?:: [^=]+)? = ([^;]+);`).exec(
        readFileSync(new URL(file, import.meta.url), 'utf8'),
    )?.[1];

describe('site host classes', () => {
    it.each([
        ['chipin.one', 'prod'],
        ['site-cutover.chipin.one', 'prod'],
        ['dev.chipin.one', 'dev'],
        ['site-dev.chipin.one', 'dev'],
        ['0a1b2c3d-chipin-site-preview.example.workers.dev', 'preview'],
        ['pr-9-chipin-site-preview.example.workers.dev', 'preview'],
        ['CHIPIN.ONE', 'prod'],
        ['chipin.one:443', 'prod'],
        ['Site-Dev.Chipin.One:8443', 'dev'],
        ['0A1B2C3D-CHIPIN-SITE-PREVIEW.example.workers.dev', 'preview'],
    ])('%s is %s', (host, hostClass) => {
        expect(classifyHost(host, SITE_HOSTS, SUB)).toBe(hostClass);
    });

    it.each([
        'www.chipin.one',
        'www-cutover.chipin.one',
        'app.chipin.one',
        'app-dev.chipin.one',
        'app-preview.chipin.one',
        'site-preview.chipin.one',
        'x.chipin.one',
        'x.dev.chipin.one',
        'chipin.one.evil.example',
        'evilchipin.one',
        'chipin.one.',
        'chipin-site-preview.example.workers.dev',
        'a.b-chipin-site-preview.example.workers.dev',
        'abc-chipin-site-preview.other.workers.dev',
        'abc-chipin-site-preview.example.workers.dev.evil.example',
        'abc-chipin-app-preview.example.workers.dev',
        'chipin-site.example.workers.dev',
        'chipin-site-dev.example.workers.dev',
        'chipin-frontend-abc-sylliks-projects.vercel.app',
    ])('%s has no site class', host => {
        expect(classifyHost(host, SITE_HOSTS, SUB)).toBeNull();
    });

    it('matches no workers.dev host while the subdomain is unset (fail closed)', () => {
        expect(classifyHost('abc-chipin-site-preview.example.workers.dev', SITE_HOSTS, '')).toBe(
            null,
        );
        expect(classifyHost('abc-chipin-site-preview..workers.dev', SITE_HOSTS, '')).toBeNull();
    });

    it('lists the temporary cut-over host in the prod class until PR 5b', () => {
        expect(SITE_HOSTS.prod).toContain('site-cutover.chipin.one');
    });
});

describe('www host classes', () => {
    it.each([
        ['www.chipin.one', 'prod'],
        ['WWW.chipin.one:443', 'prod'],
        ['www-cutover.chipin.one', 'prod'],
    ])('%s is %s', (host, hostClass) => {
        expect(classifyHost(host, WWW_HOSTS, SUB)).toBe(hostClass);
    });

    it.each([
        'chipin.one',
        'www.chipin.one.evil.example',
        'x.www.chipin.one',
        'www.dev.chipin.one',
        'abc-chipin-www.example.workers.dev',
        'chipin-www.example.workers.dev',
        'site-cutover.chipin.one',
    ])('%s has no www class', host => {
        expect(classifyHost(host, WWW_HOSTS, SUB)).toBeNull();
    });
});

describe('the committed workers.dev subdomain (default)', () => {
    it('accepts a site preview version host of the zone account', () => {
        expect(classifyHost('abc123-chipin-site-preview.olegbalah.workers.dev', SITE_HOSTS)).toBe(
            'preview',
        );
    });

    it.each([
        'chipin-site.olegbalah.workers.dev',
        'chipin-site-dev.olegbalah.workers.dev',
        'chipin-site-preview.olegbalah.workers.dev',
        'abc-chipin-app-preview.olegbalah.workers.dev',
        'abc-chipin-site-preview.olegbalah-evil.workers.dev',
        'abc-chipin-site-preview.olegbalah.workers.dev.evil.example',
        'abc-chipin-site-preview.x.olegbalah.workers.dev',
        'abc-chipin-site-preview.example.workers.dev',
    ])('refuses %s', host => {
        expect(classifyHost(host, SITE_HOSTS)).toBeNull();
        expect(classifyHost(host, WWW_HOSTS)).toBeNull();
    });
});

describe('shared constants', () => {
    it('uses the same workers.dev subdomain as the app Workers', () => {
        expect(constantOf('./hostClass.ts', 'WORKERS_DEV_SUBDOMAIN')).toBe(
            constantOf('../../app/cloudflare/hostClass.ts', 'WORKERS_DEV_SUBDOMAIN'),
        );
        expect(JSON.stringify(WORKERS_DEV_SUBDOMAIN)).toBe(
            constantOf('./hostClass.ts', 'WORKERS_DEV_SUBDOMAIN')?.replaceAll("'", '"'),
        );
        expect(WORKERS_DEV_SUBDOMAIN).toBe('olegbalah');
    });

    it('has the same deploy target rule as the app', () => {
        expect(readFileSync(new URL('./deployTarget.ts', import.meta.url), 'utf8')).toContain(
            readFileSync(new URL('../../app/cloudflare/deployTarget.ts', import.meta.url), 'utf8')
                .split('\n')
                .slice(4)
                .join('\n'),
        );
    });

    it('builds the exact preview pattern of the spec', () => {
        expect(previewHostPattern('chipin-site-preview', SUB)?.source).toBe(
            '^[a-z0-9-]+-chipin-site-preview\\.example\\.workers\\.dev$',
        );
        expect(previewHostPattern('chipin-site-preview', '')).toBeNull();
    });

    it.each([undefined, '', 'production', 'Prod'])('refuses the Worker class %j', value => {
        expect(parseHostClass(value)).toBeNull();
    });
});
