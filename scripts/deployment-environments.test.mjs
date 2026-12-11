import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';

import { readHint } from './forward-production-deployment.mjs';
import {
    APP_ENVIRONMENTS,
    appEnvironmentCondition,
    appEnvironmentNames,
    isAppEnvironment,
    isSiteEnvironment,
    PREVIEW_PIN_ENVIRONMENT,
    SITE_ENVIRONMENTS,
    SITE_VERCEL_PROJECT,
    siteEnvironmentCondition,
    siteEnvironmentNames,
    WORKERS_PREVIEW_ENVIRONMENTS,
    WORKERS_PRODUCTION_ENVIRONMENTS,
    workersEnvironmentNames,
} from './deployment-environments.mjs';

// chipin-frontend#801. Environment names as Vercel writes them (U+2013 EN DASH between spaces).
const APP_PRODUCTION = 'Production – chipin-frontend';
const APP_PREVIEW = 'Preview – chipin-frontend';
const SITE_PRODUCTION = 'Production – chipin-site';
const SITE_PREVIEW = 'Preview – chipin-site';

const WORKFLOWS = '.github/workflows';
const workflowFiles = readdirSync(WORKFLOWS).filter(name => /\.ya?ml$/u.test(name));
const readWorkflow = name => readFileSync(join(WORKFLOWS, name), 'utf8');

// A `deployment_status` payload as GitHub delivers it for a Vercel deployment.
const payload = environment => ({
    deployment: {
        id: 7946283729,
        sha: '0a99625a'.padEnd(40, '0'),
        environment,
        creator: { login: 'vercel[bot]' },
    },
    deployment_status: {
        state: 'success',
        environment,
        creator: { login: 'vercel[bot]' },
    },
});

// Dry run of the workflow condition: GitHub evaluates `contains(fromJSON('<array>'), value)` as array membership with
// case-insensitive string comparison. The array is read from the workflow text itself, so this checks what runs.
const CONDITION = /contains\(fromJSON\('(\[[^']*\])'\), github\.event\.deployment\.environment\)/gu;
const evaluateConditions = (text, event) => {
    const matches = [...text.matchAll(CONDITION)];
    expect(matches.length).toBeGreaterThan(0);
    return matches.map(([, array]) =>
        JSON.parse(array).some(
            name => name.toLowerCase() === String(event.deployment.environment).toLowerCase(),
        ),
    );
};

describe('app environment names', () => {
    test('are the unsuffixed and the chipin-frontend-suffixed names', () => {
        expect(APP_ENVIRONMENTS).toEqual({
            Production: ['Production', APP_PRODUCTION],
            Preview: ['Preview', APP_PREVIEW],
        });
        expect(Object.isFrozen(APP_ENVIRONMENTS.Production)).toBe(true);
        expect(appEnvironmentNames('Production')).toBe(APP_ENVIRONMENTS.Production);
        expect(() => appEnvironmentNames('production')).toThrow(/Unknown deployment kind/u);
        expect(() => appEnvironmentNames('toString')).toThrow(/Unknown deployment kind/u);
    });

    test.each([
        ['Production', 'Production', true],
        ['Production', APP_PRODUCTION, true],
        ['Production', SITE_PRODUCTION, false],
        ['Production', 'Preview', false],
        ['Production', APP_PREVIEW, false],
        ['Production', 'production', false],
        ['Production', 'Production - chipin-frontend', false],
        ['Production', 'Production – chipin-frontend-x', false],
        ['Production', undefined, false],
        ['Preview', 'Preview', true],
        ['Preview', APP_PREVIEW, true],
        ['Preview', SITE_PREVIEW, false],
        ['Preview', APP_PRODUCTION, false],
    ])('%s matches %j: %s', (kind, environment, expected) => {
        expect(isAppEnvironment(kind, environment)).toBe(expected);
    });

    test('the workflow condition embeds the list as JSON', () => {
        expect(appEnvironmentCondition('Production')).toBe(
            `contains(fromJSON('["Production","${APP_PRODUCTION}"]'), github.event.deployment.environment)`,
        );
    });
});

// chipin-frontend#499 item 7: the site's names, used by indexnow.yml.
describe('site environment names', () => {
    test('are only the chipin-site-suffixed names', () => {
        expect(SITE_VERCEL_PROJECT).toBe('chipin-site');
        expect(SITE_ENVIRONMENTS).toEqual({
            Production: [SITE_PRODUCTION],
            Preview: [SITE_PREVIEW],
        });
        expect(Object.isFrozen(SITE_ENVIRONMENTS)).toBe(true);
        expect(Object.isFrozen(SITE_ENVIRONMENTS.Production)).toBe(true);
        expect(siteEnvironmentNames('Production')).toBe(SITE_ENVIRONMENTS.Production);
        expect(() => siteEnvironmentNames('production')).toThrow(/Unknown deployment kind/u);
    });

    test.each([
        ['Production', SITE_PRODUCTION, true],
        ['Production', 'Production', false],
        ['Production', APP_PRODUCTION, false],
        ['Production', SITE_PREVIEW, false],
        ['Production', 'Production - chipin-site', false],
        ['Production', 'production – chipin-site', false],
        ['Production', undefined, false],
        ['Preview', SITE_PREVIEW, true],
        ['Preview', 'Preview', false],
        ['Preview', APP_PREVIEW, false],
    ])('%s matches %j: %s', (kind, environment, expected) => {
        expect(isSiteEnvironment(kind, environment)).toBe(expected);
    });

    test('no name belongs to both projects', () => {
        const app = [...APP_ENVIRONMENTS.Production, ...APP_ENVIRONMENTS.Preview];
        const site = [...SITE_ENVIRONMENTS.Production, ...SITE_ENVIRONMENTS.Preview];
        expect(
            app.filter(name => site.some(other => other.toLowerCase() === name.toLowerCase())),
        ).toEqual([]);
    });

    test('the workflow condition embeds the list as JSON', () => {
        expect(siteEnvironmentCondition('Production')).toBe(
            `contains(fromJSON('["${SITE_PRODUCTION}"]'), github.event.deployment.environment)`,
        );
    });
});

describe('workflows filter the deployment environment only through the shared list', () => {
    test.each(workflowFiles)('%s has no hand-written environment comparison', name => {
        const text = readWorkflow(name);
        // Every reference to the environment is the shared condition: no `==`, `contains(<env>, …)`,
        // `startsWith(…)` or other hand-written test, and no `deployment_status.environment`.
        const references = text.match(/deployment(_status)?\.environment\b/gu) ?? [];
        const conditions = [...text.matchAll(CONDITION)];
        expect(references).toHaveLength(conditions.length);
        for (const [, array] of conditions) {
            const names = JSON.parse(array);
            expect([
                APP_ENVIRONMENTS.Production,
                APP_ENVIRONMENTS.Preview,
                SITE_ENVIRONMENTS.Production,
            ]).toContainEqual(names);
        }
    });

    test('the Production workflows use the shared Production condition', () => {
        const production = workflowFiles.filter(name =>
            readWorkflow(name).includes('github.event.deployment.environment'),
        );
        expect(production.sort()).toEqual([
            'forward-production-deployment.yml',
            'indexnow.yml',
            'release-on-production.yml',
        ]);
        for (const name of production.filter(file => file !== 'indexnow.yml')) {
            const workflow = parse(readWorkflow(name));
            for (const job of Object.values(workflow.jobs)) {
                if (typeof job.if === 'string' && job.if.includes('deployment.environment'))
                    expect(job.if).toContain(appEnvironmentCondition('Production'));
            }
        }
    });

    test('indexnow.yml uses the shared site Production condition and no app name', () => {
        const text = readWorkflow('indexnow.yml');
        const job = parse(text).jobs.ping;
        expect(job.if).toContain(siteEnvironmentCondition('Production'));
        expect([...text.matchAll(CONDITION)]).toHaveLength(1);
        expect(text).not.toContain(appEnvironmentCondition('Production'));
    });
});

describe('dry run on deployment_status payloads', () => {
    const cases = [
        ['Production', true],
        [APP_PRODUCTION, true],
        [SITE_PRODUCTION, false],
        ['Preview', false],
        [APP_PREVIEW, false],
        [SITE_PREVIEW, false],
    ];

    // The IndexNow ping runs only for the site's Production deployment (#499 item 7).
    test.each(cases)('%s → IndexNow runs: %s', environment => {
        const indexnow = parse(readWorkflow('indexnow.yml'));
        expect(evaluateConditions(indexnow.jobs.ping.if, payload(environment))).toEqual([
            environment === SITE_PRODUCTION,
        ]);
    });

    test.each(cases)('%s → release and forward run: %s', (environment, expected) => {
        const event = payload(environment);
        const release = parse(readWorkflow('release-on-production.yml'));
        const forward = parse(readWorkflow('forward-production-deployment.yml'));
        expect(evaluateConditions(release.jobs.guard.if, event)).toEqual([expected]);
        expect(evaluateConditions(release.concurrency.group, event)).toEqual([expected]);
        expect(evaluateConditions(forward.jobs.forward.if, event)).toEqual([expected]);
        expect(readHint(event) !== null).toBe(expected);
    });
});

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §5.2.
describe('Workers environment names', () => {
    test('are the names of the spec, with the Workers prefix and an EN DASH', () => {
        expect(WORKERS_PREVIEW_ENVIRONMENTS).toEqual({
            app: 'Workers Preview – chipin-app',
            site: 'Workers Preview – chipin-site',
        });
        expect(WORKERS_PRODUCTION_ENVIRONMENTS).toEqual({
            app: 'Workers Production – chipin-app',
            site: 'Workers Production – chipin-site',
            www: 'Workers Production – chipin-www',
        });
        expect(PREVIEW_PIN_ENVIRONMENT).toBe('Preview pin – app-preview.chipin.one');
    });

    test('never equal a Vercel name, case-insensitively (GitHub compares environments that way)', () => {
        const vercel = [
            ...APP_ENVIRONMENTS.Production,
            ...APP_ENVIRONMENTS.Preview,
            ...SITE_ENVIRONMENTS.Production,
            ...SITE_ENVIRONMENTS.Preview,
        ].map(name => name.toLowerCase());
        for (const name of workersEnvironmentNames()) {
            expect(vercel).not.toContain(name.toLowerCase());
            for (const kind of ['Production', 'Preview']) {
                expect(isAppEnvironment(kind, name)).toBe(false);
                expect(isSiteEnvironment(kind, name)).toBe(false);
            }
        }
        expect(new Set(workersEnvironmentNames().map(n => n.toLowerCase())).size).toBe(6);
    });
});
