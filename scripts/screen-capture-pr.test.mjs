import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';

import {
    codeText,
    COMMENT_MARKER,
    globToRegExp,
    main,
    MANIFEST_PATH,
    MAP_PATH,
    parseCaptureMap,
    parseMeta,
    MAX_NOT_CAPTURED,
    MAX_SLOTS,
    parseScreensLine,
    PR_VARIANTS,
    pngArtifactName,
    REASON,
    renderComment,
    renderNoScreensComment,
    sameScreensLine,
    selectScreens,
} from './screen-capture-pr.mjs';

// chipin-frontend#1096.
const repoManifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const repoMap = JSON.parse(readFileSync(MAP_PATH, 'utf8'));

const row = (id, extra = {}) => ({ id, app: 'app', kind: 'screen', path: '/', ...extra });
const manifest = {
    screens: [
        row('dashboard'),
        row('group'),
        row('group.settings'),
        row('friend-join', { capture: 'manual', notes: 'Manual until\nthe `token` | lands' }),
        row('friends'),
        row('settings'),
        row('activity'),
    ],
};
const map = {
    version: 1,
    maxScreens: 4,
    rules: [
        { paths: ['app/pages/group-page/**'], screens: ['group'] },
        { paths: ['app/pages/Dashboard*'], screens: ['dashboard'] },
        { paths: ['app/pages/friends-page/**', 'app/routes/friends/**'], screens: ['friends'] },
        { paths: ['app/pages/settings-page/**'], screens: ['settings'] },
        { paths: ['app/pages/activity-page/**'], screens: ['activity'] },
        { paths: ['site/pages/[locale]/index.astro'], screens: ['settings'] },
        { paths: ['site/**'], screens: ['dashboard'] },
    ],
};
const select = (changedFiles, prBody = '') =>
    selectScreens({ changedFiles, prBody, manifest, map });

describe('globToRegExp', () => {
    test('`**` crosses folders, `*` stays inside one, the rest is literal', () => {
        expect(globToRegExp('a/**').test('a/b/c.ts')).toBe(true);
        expect(globToRegExp('a/**').test('ab/c.ts')).toBe(false);
        expect(globToRegExp('a/**/c.ts').test('a/c.ts')).toBe(true);
        expect(globToRegExp('a/**/c.ts').test('a/x/y/c.ts')).toBe(true);
        expect(globToRegExp('a/Page*').test('a/Page.test.tsx')).toBe(true);
        expect(globToRegExp('a/Page*').test('a/Page/x.tsx')).toBe(false);
        expect(globToRegExp('p/[locale]/i.astro').test('p/[locale]/i.astro')).toBe(true);
        expect(globToRegExp('p/[locale]/i.astro').test('p/l/i.astro')).toBe(false);
        expect(globToRegExp('a.b').test('axb')).toBe(false);
    });
});

describe('selectScreens from the changed files', () => {
    test('takes the rows of the matching rules once, in manifest order', () => {
        expect(
            select([
                'app/pages/friends-page/A.tsx',
                'app/pages/group-page/x/B.tsx',
                'app/pages/DashboardPage.tsx',
                'app/routes/friends/route.ts',
                'app/components/shared.tsx',
            ]),
        ).toEqual({
            source: 'files',
            selected: ['dashboard', 'group', 'friends'],
            notCaptured: [],
            notCapturedMore: 0,
        });
    });

    test('uses only the first matching rule of a file', () => {
        expect(select(['site/pages/[locale]/index.astro']).selected).toEqual(['settings']);
        expect(select(['site/lib/stats.ts']).selected).toEqual(['dashboard']);
    });

    test('selects nothing for shared code', () => {
        expect(select(['app/styles/tokens.css'])).toEqual({
            source: 'none',
            selected: [],
            notCaptured: [],
            notCapturedMore: 0,
        });
    });

    test('keeps at most maxScreens and names the rest', () => {
        const result = select([
            'app/pages/DashboardPage.tsx',
            'app/pages/group-page/a.ts',
            'app/pages/friends-page/a.ts',
            'app/pages/settings-page/a.ts',
            'app/pages/activity-page/a.ts',
        ]);

        expect(result.selected).toEqual(['dashboard', 'group', 'friends', 'settings']);
        expect(result.notCaptured).toEqual([{ id: 'activity', reason: REASON.overLimit(4) }]);
        expect(REASON.overLimit(4)).toBe(
            'over the limit of 4 screens per PR run; name the screens with a Screens: line',
        );
    });
});

describe('selectScreens from the Screens: line', () => {
    test('replaces the file selection', () => {
        expect(
            select(['app/pages/DashboardPage.tsx'], 'Intro\n\nScreens: group.settings, `group`\n'),
        ).toEqual({
            source: 'body',
            selected: ['group.settings', 'group'],
            notCaptured: [],
            notCapturedMore: 0,
        });
    });

    test('`none` selects nothing', () => {
        expect(select(['app/pages/DashboardPage.tsx'], 'screens: None')).toEqual({
            source: 'body',
            selected: [],
            notCaptured: [],
            notCapturedMore: 0,
        });
    });

    test('names manual rows with their notes, unknown ids, and wrong ids without their text', () => {
        const result = select([], 'Screens: friend-join ghost Group_X group ghost');

        expect(result.selected).toEqual(['group']);
        expect(result.notCaptured).toEqual([
            { id: 'friend-join', reason: 'capture: manual: Manual until the token lands' },
            { id: 'ghost', reason: 'not a manifest row' },
            { id: null, reason: REASON.invalid },
        ]);
        expect(JSON.stringify(result)).not.toContain('Group_X');
    });

    test('stops at the first value that does not look like an id', () => {
        expect(parseScreensLine('Screens: group.settings (the settings tab), group')).toEqual([
            'group.settings',
        ]);
        const result = select([], 'Screens: group $(rm -rf) friends');
        expect(result.selected).toEqual(['group']);
        expect(JSON.stringify(result)).not.toContain('rm -rf');
    });

    test('never reads the next line after an empty Screens: line', () => {
        expect(parseScreensLine('Screens:\nFixes the group header.')).toBe(null);
        expect(parseScreensLine('Screens:   \ngroup')).toBe(null);
        expect(select(['app/pages/DashboardPage.tsx'], 'Screens:\ngroup').source).toBe('files');
        expect(parseScreensLine('Screens:\n\nScreens: friends')).toEqual(['friends']);
    });

    test('ignores a line inside an HTML comment', () => {
        expect(parseScreensLine('<!-- Screens: group -->')).toBe(null);
        expect(parseScreensLine('<!--\nScreens: group\n-->\nScreens: friends')).toEqual([
            'friends',
        ]);
        expect(parseScreensLine('<!-- unclosed\nScreens: group')).toBe(null);
    });

    test('lists at most 20 entries that are not captured and counts the rest', () => {
        const ghosts = Array.from({ length: 25 }, (_, index) => `ghost-${index}`).join(' ');
        const result = select([], `Screens: ${ghosts}`);

        expect(result.notCaptured).toHaveLength(MAX_NOT_CAPTURED);
        expect(result.notCapturedMore).toBe(5);
        const body = renderComment({ selection: result, before: null, after: null, meta });
        expect(body).toContain('- and 5 more');
    });

    test('applies the limit to the line too', () => {
        const result = select([], 'Screens: dashboard group group.settings friends settings');

        expect(result.selected).toHaveLength(4);
        expect(result.notCaptured).toEqual([{ id: 'settings', reason: REASON.overLimit(4) }]);
    });

    test('ignores a line inside fenced code', () => {
        expect(parseScreensLine('```\nScreens: group\n```\n~~~md\nScreens: dashboard\n~~~\n')).toBe(
            null,
        );
        expect(select(['app/pages/DashboardPage.tsx'], '```\nScreens: group\n```').source).toBe(
            'files',
        );
        expect(parseScreensLine('```\nScreens: group\n```\nScreens: friends')).toEqual(['friends']);
    });
});

describe('parseCaptureMap', () => {
    test('rejects a malformed map', () => {
        expect(() => parseCaptureMap({ version: 2, maxScreens: 4, rules: [] })).toThrow();
        expect(() =>
            parseCaptureMap({ version: 1, maxScreens: 4, rules: [{ paths: [], screens: ['a'] }] }),
        ).toThrow();
        expect(() =>
            parseCaptureMap({
                version: 1,
                maxScreens: 4,
                rules: [{ paths: ['a'], screens: ['A B'] }],
            }),
        ).toThrow();
        // More rows than the workflow has upload slots.
        expect(() => parseCaptureMap({ ...map, maxScreens: MAX_SLOTS + 1 })).toThrow();
        expect(parseCaptureMap({ ...map, maxScreens: MAX_SLOTS }).maxScreens).toBe(MAX_SLOTS);
    });
});

describe('docs/design-system/screens.capture-map.json', () => {
    const rows = new Map(repoManifest.screens.map(entry => [entry.id, entry]));
    const tracked = execFileSync('git', ['ls-files'], {
        cwd: resolve(import.meta.dirname, '..'),
        encoding: 'utf8',
    })
        .split('\n')
        .filter(Boolean);
    const parsed = parseCaptureMap(repoMap);

    test('names only auto rows of the manifest', () => {
        const problems = parsed.rules
            .flatMap(rule => rule.screens)
            .filter(id => !rows.has(id) || rows.get(id).capture === 'manual');

        expect(problems).toEqual([]);
    });

    test('every path pattern matches a tracked file', () => {
        const unmatched = parsed.rules.flatMap(rule =>
            rule.paths.filter(
                (path, index) => !tracked.some(file => rule.patterns[index].test(file)),
            ),
        );

        expect(unmatched).toEqual([]);
    });

    // Every page, modal and route folder (and flat page file) is mapped, or knowingly not.
    test('covers every page, modal and route entry', () => {
        const unmapped = {
            'apps/app/src/pages/': ['solo-page', 'GlobalHooks.tsx', 'GlobalHooks.test.tsx'],
            'apps/app/src/components/modals/': [
                'base-alert-dialog',
                'base-modal',
                'components',
                'early-supporter-promo-modal',
                'index.ts',
                'modal-router',
            ],
            'apps/app/src/app/router/routes/': ['home'],
        };
        const problems = Object.entries(unmapped).flatMap(([folder, allowed]) => {
            const entries = [
                ...new Set(
                    tracked
                        .filter(file => file.startsWith(folder))
                        .map(file => file.slice(folder.length).split('/')[0]),
                ),
            ];
            return entries
                .filter(entry => !allowed.includes(entry))
                .filter(entry => {
                    const files = tracked.filter(
                        file =>
                            file === `${folder}${entry}` || file.startsWith(`${folder}${entry}/`),
                    );
                    return !files.some(file =>
                        parsed.rules.some(rule =>
                            rule.patterns.some(pattern => pattern.test(file)),
                        ),
                    );
                })
                .map(entry => `${folder}${entry}`);
        });

        expect(problems).toEqual([]);
    });

    test('maps a page folder, a flat page, a route, a modal and the site', () => {
        const pick = files =>
            selectScreens({ changedFiles: files, prBody: '', manifest: repoManifest, map: repoMap })
                .selected;

        expect(pick(['apps/app/src/pages/group-page/GroupPage.tsx'])).toEqual(['group']);
        expect(pick(['apps/app/src/pages/DashboardPage.tsx'])).toEqual(['dashboard']);
        expect(pick(['apps/app/src/app/router/routes/friendJoin/route.ts'])).toEqual([
            'friend-join.invalid',
        ]);
        expect(pick(['apps/app/src/components/modals/settle-up-modal/SettleUpModal.tsx'])).toEqual([
            'modal.settle-up.choose-debt',
        ]);
        expect(pick(['apps/site/src/pages/[locale]/terms.astro'])).toEqual(['site.terms.ru']);
        expect(pick(['apps/site/src/components/landing/Hero.astro'])).toEqual(['site.home']);
        expect(pick(['apps/app/src/components/invite/InviteQRModal.tsx'])).toEqual([
            'modal.invite-qr.group',
        ]);
        expect(pick(['apps/app/src/features/activity/ActivityHeader.tsx'])).toEqual(['activity']);
        expect(pick(['packages/tokens/src/colors.ts', 'apps/app/src/design-system/x.tsx'])).toEqual(
            [],
        );
    });
});

const SHA_BEFORE = 'a'.repeat(40);
const SHA_AFTER = 'b'.repeat(40);
const meta = {
    repository: 'ChipIn-one/chipin-frontend',
    runId: '42',
    beforeSha: SHA_BEFORE,
    afterSha: SHA_AFTER,
    beforeResult: 'success',
    afterResult: 'success',
};
const light390 = { theme: 'light', width: 390 };
const index = ({ taken = [], missing = [], manual = [], rows = taken } = {}) => ({
    schemaVersion: 1,
    flows: [],
    ungrouped: rows.map(id => ({
        id,
        captures: taken.includes(id) ? [{ ...light390, file: `png/${id}__light__390.png` }] : [],
    })),
    manual: manual.map(id => ({ id, note: '' })),
    missing,
});

describe('renderComment', () => {
    test('links each side’s PNG and names the SHAs', () => {
        const body = renderComment({
            selection: { source: 'files', selected: ['group'], notCaptured: [] },
            before: index({ taken: ['group'] }),
            after: index({ taken: ['group'] }),
            links: {
                [pngArtifactName('before', 'group', light390)]: '101',
                [pngArtifactName('after', 'group', light390)]: '102',
            },
            meta,
        });

        expect(body.startsWith(COMMENT_MARKER)).toBe(true);
        expect(body).toContain('Before: `aaaaaaa` (merge base) · After: `bbbbbbb` (PR head)');
        expect(body).toContain(
            '| `group` light 390 | [PNG](https://github.com/ChipIn-one/chipin-frontend/actions/runs/42/artifacts/101) | [PNG](https://github.com/ChipIn-one/chipin-frontend/actions/runs/42/artifacts/102) |',
        );
        expect(body).not.toContain('Not captured');
        expect(body).toContain('`Screens: none`');
    });

    test('names a new row, a missing variant with its escaped reason, and the selection’s rows', () => {
        const body = renderComment({
            selection: {
                source: 'body',
                selected: ['group', 'group.settings'],
                notCaptured: [{ id: 'ghost', reason: 'not a manifest row' }],
            },
            before: index({ taken: ['group'] }),
            after: index({
                taken: ['group'],
                rows: ['group', 'group.settings'],
                missing: [
                    {
                        id: 'group.settings',
                        variant: light390,
                        reason: 'open light 390: `x` | y\nsecond line',
                    },
                ],
            }),
            links: { [pngArtifactName('after', 'group', light390)]: '7' },
            meta,
        });

        expect(body).toContain('| `group` light 390 | not uploaded | [PNG](');
        expect(body).toContain('| `group.settings` light 390 | new row | missing |');
        expect(body).toContain('- `ghost`: not a manifest row');
        expect(body).toContain('- `group.settings`: new row: not on the base');
        expect(body).toContain(
            '- `group.settings`: light 390 (after): `open light 390: x y second line`',
        );
        expect(body).toContain('- `group`: light 390 (before): the PNG was not uploaded');
    });

    test('says when a side succeeded but uploaded nothing', () => {
        const body = renderComment({
            selection: { source: 'files', selected: ['group'], notCaptured: [] },
            before: index({ taken: ['group'] }),
            after: null,
            links: {},
            meta,
        });

        expect(body).toContain('The after capture uploaded no captures');
        expect(body).not.toContain('failed (job: success)');
    });

    test('names a row without the PR variant', () => {
        const body = renderComment({
            selection: { source: 'body', selected: ['wide'], notCaptured: [] },
            before: index({ rows: ['wide'] }),
            after: index({ rows: ['wide'] }),
            links: {},
            meta,
        });

        expect(body).toContain('| `wide` light 390 | no variant | no variant |');
        expect(body).toContain('- `wide`: no light 390 variant for this row');
    });

    test('says which side failed', () => {
        const body = renderComment({
            selection: { source: 'files', selected: ['group'], notCaptured: [] },
            before: null,
            after: index({ taken: ['group'] }),
            links: {},
            meta: { ...meta, beforeResult: 'failure' },
        });

        expect(body).toContain('The before capture failed (job: failure)');
        expect(body).toContain('/actions/runs/42');
        expect(body).toContain('| `group` light 390 | failed | not uploaded |');
    });

    test('drops invalid meta and link values', () => {
        const body = renderComment({
            selection: { source: 'files', selected: ['group', 'Bad id'], notCaptured: [] },
            before: index({ taken: ['group'] }),
            after: index({ taken: ['group'] }),
            links: { [pngArtifactName('after', 'group', light390)]: '1) [x](http://evil' },
            meta: { ...meta, repository: 'evil.com/x/y', beforeSha: 'zz' },
        });

        expect(body).not.toContain('evil');
        expect(body).not.toContain('Bad id');
        expect(body).toContain('Before: `unknown`');
        expect(parseMeta({ beforeResult: 'hacked' }).beforeResult).toBe('unknown');
    });

    test('renders the no-screens comment without stale links', () => {
        const body = renderNoScreensComment(
            { source: 'body', selected: [], notCaptured: [{ id: null, reason: REASON.invalid }] },
            meta,
        );

        expect(body.startsWith(COMMENT_MARKER)).toBe(true);
        expect(body).toContain('No screens selected for `bbbbbbb`');
        expect(body).toContain('- Screens: line: a value of the Screens: line is not a screen id');
        expect(body).not.toContain('[PNG]');
        expect(
            renderComment({
                selection: { selected: [], notCaptured: [] },
                before: null,
                after: null,
                meta,
            }),
        ).toContain('No screens selected');
    });

    test('codeText strips backticks, pipes and line breaks', () => {
        expect(codeText('a`b|c\r\nd')).toBe('a b c d');
        expect(codeText('x'.repeat(300))).toHaveLength(200);
    });
});

describe('the CLI', () => {
    test('select prints the selection as JSON', () => {
        const dir = mkdtempSync(join(tmpdir(), 'screen-capture-pr-'));
        writeFileSync(join(dir, 'files.txt'), 'apps/app/src/pages/group-page/GroupPage.tsx\n');
        writeFileSync(join(dir, 'body.md'), 'No line here');
        let output = '';

        main(['select', '--files', join(dir, 'files.txt'), '--body', join(dir, 'body.md')], {
            write: text => {
                output += text;
            },
        });

        expect(JSON.parse(output)).toEqual({
            source: 'files',
            selected: ['group'],
            notCaptured: [],
            notCapturedMore: 0,
            unchanged: false,
        });
    });

    test('comment reads missing index files as a failed side', () => {
        const dir = mkdtempSync(join(tmpdir(), 'screen-capture-pr-'));
        writeFileSync(
            join(dir, 'selection.json'),
            JSON.stringify({ source: 'files', selected: ['group'], notCaptured: [] }),
        );
        writeFileSync(
            join(dir, 'meta.json'),
            JSON.stringify({ ...meta, beforeResult: 'failure', afterResult: 'cancelled' }),
        );
        let output = '';

        main(
            [
                'comment',
                '--selection',
                join(dir, 'selection.json'),
                '--meta',
                join(dir, 'meta.json'),
                '--before',
                join(dir, 'absent.json'),
            ],
            {
                write: text => {
                    output += text;
                },
            },
        );

        expect(output).toContain('The before capture failed');
        expect(output).toContain('The after capture failed');
    });

    test('select with --previous-body reports an edit that keeps the Screens: line as unchanged', () => {
        const dir = mkdtempSync(join(tmpdir(), 'screen-capture-pr-'));
        writeFileSync(join(dir, 'files.txt'), 'apps/app/src/pages/group-page/GroupPage.tsx\n');
        writeFileSync(join(dir, 'old.md'), 'Old text\nScreens: group');
        writeFileSync(join(dir, 'body.md'), 'New text\nScreens: group');
        writeFileSync(join(dir, 'changed.md'), 'Screens: friends');
        const run = previous => {
            let output = '';
            main(
                [
                    'select',
                    '--files',
                    join(dir, 'files.txt'),
                    '--body',
                    join(dir, previous === 'changed' ? 'changed.md' : 'body.md'),
                    '--previous-body',
                    join(dir, 'old.md'),
                ],
                {
                    write: text => {
                        output += text;
                    },
                },
            );
            return JSON.parse(output);
        };

        expect(run('same')).toMatchObject({ unchanged: true, selected: [] });
        expect(run('changed')).toMatchObject({ unchanged: false, selected: ['friends'] });
        expect(sameScreensLine('no line', 'still none')).toBe(true);
    });

    test('rejects an unknown command', () => {
        expect(() => main(['nope'])).toThrow(/Unknown command/);
    });
});

describe('the workflows', () => {
    const workflow = name =>
        parse(readFileSync(resolve(import.meta.dirname, `../.github/workflows/${name}`), 'utf8'));
    const pr = workflow('screen-capture-pr.yml');

    test('have an upload slot per side for every row a run can select', () => {
        const steps = pr.jobs.comment.steps.map(step => step.id ?? '');
        for (const side of ['before', 'after']) {
            const slots = steps.filter(id => new RegExp(`^${side}-\\d+$`).test(id));
            expect(slots.length).toBeGreaterThanOrEqual(parseCaptureMap(repoMap).maxScreens);
            expect(slots.length).toBe(MAX_SLOTS);
        }
    });

    test('capture the variant the comment links', () => {
        const variants = PR_VARIANTS.map(({ theme, width }) => `${theme}:${width}`).join(',');
        expect(pr.jobs.before.with.variants).toBe(variants);
        expect(pr.jobs.after.with.variants).toBe(variants);
    });

    test('put no expression inside a run block', () => {
        const runs = ['screen-capture-pr.yml', 'screen-capture.yml'].flatMap(name =>
            Object.values(workflow(name).jobs).flatMap(job =>
                (job.steps ?? [])
                    .filter(step => typeof step.run === 'string' && step.run.includes('${{'))
                    .map(step => `${name}: ${step.name}`),
            ),
        );
        expect(runs).toEqual([]);
    });
});
