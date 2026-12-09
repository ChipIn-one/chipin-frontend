// @vitest-environment node
// Host classes of the app Workers (docs/architecture/workers-release-flow.md §3).
import { describe, expect, it } from 'vitest';

import {
    classifyHost,
    CUTOVER_HOSTS,
    normalizeHost,
    parseHostClass,
    previewHostPattern,
    WORKERS_DEV_SUBDOMAIN,
} from './hostClass';

const SUB = 'example';

describe('classifyHost', () => {
    it.each([
        ['app.chipin.one', 'prod'],
        ['app-cutover.chipin.one', 'prod'],
        ['app-dev.chipin.one', 'dev'],
        ['app-preview.chipin.one', 'preview'],
        ['0a1b2c3d-chipin-app-preview.example.workers.dev', 'preview'],
        ['pr-123-chipin-app-preview.example.workers.dev', 'preview'],
    ])('%s is %s', (host, hostClass) => {
        expect(classifyHost(host, SUB)).toBe(hostClass);
    });

    it.each([
        ['APP.CHIPIN.ONE', 'prod'],
        ['App-Dev.chipin.one', 'dev'],
        ['app.chipin.one:443', 'prod'],
        ['app-dev.chipin.one:8443', 'dev'],
        ['APP-PREVIEW.chipin.one:443', 'preview'],
        ['0A1B2C3D-Chipin-App-Preview.Example.Workers.Dev', 'preview'],
    ])('lowercases and strips the port: %s is %s', (host, hostClass) => {
        expect(classifyHost(host, SUB)).toBe(hostClass);
    });

    it.each([
        // other hosts of the zone and of the site
        'chipin.one',
        'www.chipin.one',
        'dev.chipin.one',
        'site-dev.chipin.one',
        'site-cutover.chipin.one',
        'api.chipin.one',
        // extra labels and look-alike suffixes
        'x.app.chipin.one',
        'app.chipin.one.evil.example',
        'app.chipin.one.',
        'evilapp.chipin.one',
        'app-dev.chipin.one.evil.example',
        'app-preview.chipin.one.evil.example',
        'app-preview.chipin.onex',
        // the preview pattern: exactly one label before the Worker name, this subdomain only
        'chipin-app-preview.example.workers.dev',
        '-chipin-app-preview.example.workers.dev',
        'a.b-chipin-app-preview.example.workers.dev',
        'abc-chipin-app-preview.other.workers.dev',
        'abc-chipin-app-preview.example.workers.dev.evil.example',
        'abc-chipin-app-preview.example.workers.devx',
        'abc-chipin-app-preview.x.example.workers.dev',
        'abc-chipin-app-previewx.example.workers.dev',
        'abc_x-chipin-app-preview.example.workers.dev',
        // the other Workers of the account
        'abc-chipin-site-preview.example.workers.dev',
        'chipin-app.example.workers.dev',
        'chipin-app-dev.example.workers.dev',
        // the Vercel hosts of today
        'chipin-frontend-abc-sylliks-projects.vercel.app',
        '',
    ])('%s has no class', host => {
        expect(classifyHost(host, SUB)).toBeNull();
    });

    it('keeps the classes apart: no host is in two classes', () => {
        const hosts = [
            'app.chipin.one',
            'app-cutover.chipin.one',
            'app-dev.chipin.one',
            'app-preview.chipin.one',
        ];

        expect(new Set(hosts.map(host => classifyHost(host, SUB)))).toEqual(
            new Set(['prod', 'dev', 'preview']),
        );
    });

    it('lists the temporary cut-over host in the prod class until PR 5b', () => {
        expect(CUTOVER_HOSTS).toEqual(['app-cutover.chipin.one']);
    });

    it('matches no workers.dev host while the subdomain is unset (fail closed)', () => {
        expect(classifyHost('abc-chipin-app-preview..workers.dev', '')).toBeNull();
        expect(classifyHost('abc-chipin-app-preview.example.workers.dev', '')).toBeNull();
        expect(classifyHost('app-preview.chipin.one', '')).toBe('preview');
    });

    it('uses the committed subdomain constant (the zone account) by default', () => {
        expect(WORKERS_DEV_SUBDOMAIN).toBe('olegbalah');
        expect(classifyHost('abc123-chipin-app-preview.olegbalah.workers.dev')).toBe('preview');
        expect(classifyHost('ABC123-chipin-app-preview.olegbalah.workers.dev:443')).toBe('preview');
    });

    it.each([
        'chipin-app.olegbalah.workers.dev',
        'chipin-app-dev.olegbalah.workers.dev',
        'chipin-app-preview.olegbalah.workers.dev',
        'abc-chipin-site-preview.olegbalah.workers.dev',
        'a.b-chipin-app-preview.olegbalah.workers.dev',
        'abc-chipin-app-preview.olegbalah.workers.dev.evil.example',
        'abc-chipin-app-preview.olegbalah-evil.workers.dev',
        'abc-chipin-app-preview.evilolegbalah.workers.dev',
        'abc-chipin-app-preview.x.olegbalah.workers.dev',
        'abc-chipin-app-preview.olegbalah.workers.dev.',
        'abc-chipin-app-preview.example.workers.dev',
    ])('refuses %s with the committed subdomain', host => {
        expect(classifyHost(host)).toBeNull();
    });
});

describe('previewHostPattern', () => {
    it('is the exact pattern of the spec', () => {
        expect(previewHostPattern('chipin-app-preview', SUB)?.source).toBe(
            '^[a-z0-9-]+-chipin-app-preview\\.example\\.workers\\.dev$',
        );
    });

    it.each(['', 'a.b', 'a/b', '.*'])('refuses the subdomain %j', subdomain => {
        expect(previewHostPattern('chipin-app-preview', subdomain)).toBeNull();
    });
});

describe('normalizeHost', () => {
    it.each([
        ['APP.chipin.one', 'app.chipin.one'],
        ['app.chipin.one:443', 'app.chipin.one'],
        ['app.chipin.one:', 'app.chipin.one'],
    ])('%s -> %s', (host, expected) => {
        expect(normalizeHost(host)).toBe(expected);
    });
});

describe('parseHostClass', () => {
    it.each(['prod', 'dev', 'preview'] as const)('accepts %s', value => {
        expect(parseHostClass(value)).toBe(value);
    });

    it.each([undefined, '', 'PROD', 'production', 'prod '])('refuses %j', value => {
        expect(parseHostClass(value)).toBeNull();
    });
});
