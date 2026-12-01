// The PR screen capture (chipin-frontend#1096, .github/workflows/screen-capture-pr.yml, docs/e2e-tests.md
// "Screen captures"): which manifest rows a pull request captures, and the one sticky PR comment with the before and
// after PNG links. Node built-ins only, so the workflow runs it without `npm ci`.
//
// `select`: the rows come from a `Screens: id, id` line of the PR body (`Screens: none` skips the capture), otherwise
// from the changed files through docs/design-system/screens.capture-map.json (for each file the first rule whose
// path glob matches it), at most `maxScreens`. Only validated manifest ids leave it; the body text never does.
// `comment`: the Markdown of the sticky comment from the selection, both index.json files and the uploaded PNGs'
// artifact ids. Every value from an index is checked or put in a code span without backticks, pipes and newlines.
//
//   node scripts/screen-capture-pr.mjs select --files <changed.txt> --body <body.md> [--manifest <json>] [--map <json>]
//   node scripts/screen-capture-pr.mjs comment --selection <json> --meta <json> [--before <index.json>]
//       [--after <index.json>] [--links <json>]
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const COMMENT_MARKER = '<!-- chipin-screen-capture-pr -->';
export const MANIFEST_PATH = fileURLToPath(
    new URL('../docs/design-system/screens.manifest.json', import.meta.url),
);
export const MAP_PATH = fileURLToPath(
    new URL('../docs/design-system/screens.capture-map.json', import.meta.url),
);
/** The manifest id pattern (apps/app/src/test/screenManifest.ts SCREEN_ID_PATTERN). */
export const SCREEN_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*$/u;
const MAX_ID_LENGTH = 100;
const MAX_NOTE_LENGTH = 200;
const MAX_REASON_LENGTH = 200;
const FULL_SHA = /^[0-9a-f]{40}$/u;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const NUMERIC_ID = /^[1-9][0-9]{0,19}$/u;
// `[ \t]`, not `\s`: an empty `Screens:` line must not take the next line's text.
const SCREENS_LINE = /^[ \t]*Screens:[ \t]*(\S.*)$/imu;
// A value that looks like an id (also a wrong one, reported); the first other value ends the list.
const ID_LIKE = /^[A-Za-z0-9._-]+$/u;
const HTML_COMMENT = /<!--[\s\S]*?(?:-->|$)/gu;
/** The most "Not captured" entries listed; the rest are counted. */
export const MAX_NOT_CAPTURED = 20;
const FENCE = /^\s*(```|~~~)/u;
/** The variants of a PR run (the reusable workflow's `variants` input, `light:390`). */
export const PR_VARIANTS = [{ theme: 'light', width: 390 }];
/** The upload slots per side in screen-capture-pr.yml: the most rows one run can link. */
export const MAX_SLOTS = 4;

export const REASON = {
    unknown: 'not a manifest row',
    invalid: 'a value of the Screens: line is not a screen id',
    manual: 'capture: manual',
    newRow: 'new row: not on the base',
    noVariant: variant => `no ${variant.theme} ${variant.width} variant for this row`,
    overLimit: limit =>
        `over the limit of ${limit} screens per PR run; name the screens with a Screens: line`,
};

/** A valid screen id of a sane length. */
export const isScreenId = value =>
    typeof value === 'string' && value.length <= MAX_ID_LENGTH && SCREEN_ID.test(value);

/** Text safe inside a Markdown code span and a table cell: no backticks, pipes or line breaks, capped. */
export const codeText = (value, max = MAX_REASON_LENGTH) => {
    const text = String(value ?? '')
        .replace(/[`|\r\n]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/**
 * A path glob as a RegExp: `**` matches any part of a path (also several folders, and a trailing `/**` also the
 * folder's files at any depth), `*` any characters but `/`; everything else is literal.
 */
export function globToRegExp(glob) {
    let source = '';
    for (let index = 0; index < glob.length; index += 1) {
        const char = glob[index];
        if (char === '*' && glob[index + 1] === '*') {
            source += '.*';
            index += 1;
            // `**/` also matches no folder at all.
            if (glob[index + 1] === '/') {
                source = `${source.slice(0, -2)}(?:.*/)?`;
                index += 1;
            }
        } else if (char === '*') {
            source += '[^/]*';
        } else {
            source += char.replace(/[.+?^${}()|[\]\\]/gu, '\\$&');
        }
    }
    return new RegExp(`^${source}$`, 'u');
}

/** Throws unless the map has the expected shape; returns it with its globs compiled. */
export function parseCaptureMap(map) {
    if (
        map === null ||
        typeof map !== 'object' ||
        map.version !== 1 ||
        !Number.isInteger(map.maxScreens) ||
        map.maxScreens < 1 ||
        map.maxScreens > MAX_SLOTS ||
        !Array.isArray(map.rules)
    )
        throw new Error(
            `screens.capture-map.json: expected { version: 1, maxScreens: 1-${MAX_SLOTS}, rules: [] }`,
        );
    const rules = map.rules.map((rule, index) => {
        if (
            !Array.isArray(rule?.paths) ||
            rule.paths.length === 0 ||
            !rule.paths.every(path => typeof path === 'string' && path.length > 0) ||
            !Array.isArray(rule.screens) ||
            rule.screens.length === 0 ||
            !rule.screens.every(isScreenId)
        )
            throw new Error(`screens.capture-map.json: rule ${index} needs paths and screen ids`);
        return { paths: rule.paths, screens: rule.screens, patterns: rule.paths.map(globToRegExp) };
    });
    return { maxScreens: map.maxScreens, rules };
}

/** The PR body without its fenced code blocks and HTML comments. */
export function withoutFencedCode(body) {
    const lines = [];
    let fence = null;
    for (const line of String(body ?? '').split(/\r?\n/u)) {
        const match = FENCE.exec(line);
        if (fence) {
            if (match?.[1] === fence) fence = null;
            continue;
        }
        if (match) {
            fence = match[1];
            continue;
        }
        lines.push(line);
    }
    return lines.join('\n').replace(HTML_COMMENT, '');
}

/**
 * The values of the first non-empty `Screens:` line outside fenced code and HTML comments, up to the first value
 * that does not look like an id (`Screens: group.settings (the settings tab)` gives `group.settings`); null without
 * such a line.
 */
export function parseScreensLine(body) {
    const match = SCREENS_LINE.exec(withoutFencedCode(body));
    if (!match) return null;
    const tokens = [];
    for (const raw of match[1].split(/[\s,]+/u)) {
        const token = raw.replace(/`/gu, '').trim();
        if (token.length === 0) continue;
        if (!ID_LIKE.test(token)) break;
        tokens.push(token);
    }
    return tokens;
}

/** Whether two PR bodies name the same `Screens:` values (both without a line counts as the same). */
export const sameScreensLine = (previousBody, body) =>
    JSON.stringify(parseScreensLine(previousBody)) === JSON.stringify(parseScreensLine(body));

/** At most {@link MAX_NOT_CAPTURED} entries, and how many more there were. */
export const capNotCaptured = (entries, more = 0) => ({
    notCaptured: entries.slice(0, MAX_NOT_CAPTURED),
    notCapturedMore: Math.max(0, entries.length - MAX_NOT_CAPTURED) + more,
});

const manifestRows = manifest => new Map(manifest.screens.map(row => [row.id, row]));

/**
 * The rows a PR captures: `{ source: 'body' | 'files' | 'none', selected, notCaptured: [{ id, reason }] }`. A
 * `Screens:` line replaces the files; ids it names that are not auto manifest rows are not captured, with a fixed
 * reason. A value that is not an id is reported once, without its text (`id: null`).
 */
export function selectScreens({ changedFiles, prBody, manifest, map }) {
    const { maxScreens, rules } = parseCaptureMap(map);
    const rows = manifestRows(manifest);
    const notCaptured = [];
    let source;
    let candidates;

    const tokens = parseScreensLine(prBody);
    if (tokens !== null) {
        source = 'body';
        candidates = [];
        if (!(tokens.length === 1 && tokens[0].toLowerCase() === 'none')) {
            let invalid = false;
            for (const token of tokens) {
                if (!isScreenId(token)) {
                    invalid = true;
                    continue;
                }
                const row = rows.get(token);
                if (!row) {
                    notCaptured.push({ id: token, reason: REASON.unknown });
                } else if (row.capture === 'manual') {
                    const note = codeText(row.notes, MAX_NOTE_LENGTH);
                    notCaptured.push({
                        id: token,
                        reason: note ? `${REASON.manual}: ${note}` : REASON.manual,
                    });
                } else {
                    candidates.push(token);
                }
            }
            if (invalid) notCaptured.push({ id: null, reason: REASON.invalid });
        }
    } else {
        const named = new Set();
        for (const file of changedFiles) {
            const rule = rules.find(candidate =>
                candidate.patterns.some(pattern => pattern.test(file)),
            );
            for (const id of rule?.screens ?? []) named.add(id);
        }
        // In manifest order; a map id that is not an auto row (the map test forbids it) is dropped.
        candidates = manifest.screens
            .filter(row => named.has(row.id) && row.capture !== 'manual')
            .map(row => row.id);
        source = candidates.length > 0 ? 'files' : 'none';
    }

    const unique = [...new Set(candidates)];
    const selected = unique.slice(0, maxScreens);
    for (const id of unique.slice(maxScreens))
        notCaptured.push({ id, reason: REASON.overLimit(maxScreens) });
    // Unique entries: a repeated id in the line is reported once.
    const seen = new Set();
    const uniqueNotCaptured = notCaptured.filter(entry => {
        const key = `${entry.id}\u0000${entry.reason}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    return { source, selected, ...capNotCaptured(uniqueNotCaptured) };
}

/** The non-zipped artifact name (and file name) of one PNG of one side. */
export const pngArtifactName = (side, id, { theme, width }) =>
    `${side}--${id}--${theme}-${width}.png`;

/** The PNG of a row variant inside the capture artifact (captureModel.ts captureFileName). */
export const capturePngPath = (id, { theme, width }) => `png/${id}__${theme}__${width}.png`;

const indexRows = index =>
    index && typeof index === 'object'
        ? [
              ...(Array.isArray(index.flows)
                  ? index.flows.flatMap(flow => flow?.screens ?? [])
                  : []),
              ...(Array.isArray(index.ungrouped) ? index.ungrouped : []),
          ].filter(row => row && typeof row === 'object')
        : [];

const sameVariant = (a, b) => a?.theme === b.theme && a?.width === b.width;

/**
 * One side's state of a row variant: `{ kind: 'taken' }`, `{ kind: 'missing', reason }`, `{ kind: 'new' }` (the
 * base manifest has no such row), `{ kind: 'no-variant' }` (the row has no such variant, so the index expected
 * none) or `{ kind: 'failed' }` (no index).
 */
export function variantState(index, id, variant) {
    if (!index) return { kind: 'failed' };
    const row = indexRows(index).find(candidate => candidate.id === id);
    const manual = Array.isArray(index.manual) && index.manual.some(entry => entry?.id === id);
    if (!row && !manual) return { kind: 'new' };
    if (
        row &&
        Array.isArray(row.captures) &&
        row.captures.some(capture => sameVariant(capture, variant))
    )
        return { kind: 'taken' };
    const missing = Array.isArray(index.missing)
        ? index.missing.find(entry => entry?.id === id && sameVariant(entry.variant, variant))
        : undefined;
    if (row && !manual && !missing) return { kind: 'no-variant' };
    return {
        kind: 'missing',
        reason: codeText(
            missing?.reason ?? (manual ? 'capture: manual' : 'the variant was not captured'),
        ),
    };
}

/** Why a side has no index: it did not run, it ran but uploaded nothing, or it failed. */
const sideProblem = (side, result) =>
    result === 'skipped'
        ? `The ${side} capture did not run (job: skipped), so it has no PNGs`
        : result === 'success'
          ? `The ${side} capture uploaded no captures`
          : `The ${side} capture failed (job: ${result}), so it has no PNGs`;

const shortSha = sha => (FULL_SHA.test(sha ?? '') ? sha.slice(0, 7) : 'unknown');
const variantLabel = ({ theme, width }) => `${theme} ${width}`;

/** The validated meta of a comment: repository, run id, both SHAs and both sides' job results. */
export function parseMeta(meta) {
    const repository = REPOSITORY.test(meta?.repository ?? '') ? meta.repository : null;
    const runId = NUMERIC_ID.test(String(meta?.runId ?? '')) ? String(meta.runId) : null;
    const result = value =>
        ['success', 'failure', 'cancelled', 'skipped'].includes(value) ? value : 'unknown';
    return {
        repository,
        runId,
        runUrl:
            repository && runId ? `https://github.com/${repository}/actions/runs/${runId}` : null,
        beforeSha: FULL_SHA.test(meta?.beforeSha ?? '') ? meta.beforeSha : null,
        afterSha: FULL_SHA.test(meta?.afterSha ?? '') ? meta.afterSha : null,
        beforeResult: result(meta?.beforeResult),
        afterResult: result(meta?.afterResult),
    };
}

const HOW_TO =
    'Choose the screens with a line `Screens: id, id` in the PR body (ids from docs/design-system/screens.md); ' +
    '`Screens: none` skips the capture. Without the line the changed files choose them ' +
    '(docs/design-system/screens.capture-map.json).';

/** One "Not captured" item: the id, a fixed reason, and an index's reason (`detail`) in a code span. */
const notCapturedLine = ({ id, reason, detail }) => {
    const name = isScreenId(id) ? `\`${id}\`` : 'Screens: line';
    const extra = detail ? `: \`${codeText(detail)}\`` : '';
    return `- ${name}: ${codeText(reason, 300)}${extra}`;
};

/** The "Not captured" list, at most {@link MAX_NOT_CAPTURED} items and an "and N more" line. */
const notCapturedSection = (entries, previousMore) => {
    const more = Number.isInteger(previousMore) && previousMore > 0 ? previousMore : 0;
    const capped = capNotCaptured(entries, more);
    if (capped.notCaptured.length === 0 && capped.notCapturedMore === 0) return [];
    return [
        '',
        '**Not captured**',
        '',
        ...capped.notCaptured.map(notCapturedLine),
        ...(capped.notCapturedMore > 0 ? [`- and ${capped.notCapturedMore} more`] : []),
    ];
};

/** The sticky comment when no screen is selected (it replaces an earlier one, so no stale links stay). */
export function renderNoScreensComment(selection, rawMeta) {
    const meta = parseMeta(rawMeta);
    const lines = [
        COMMENT_MARKER,
        '### Screen capture',
        '',
        `No screens selected for \`${shortSha(meta.afterSha)}\`, so nothing was captured.`,
    ];
    lines.push(
        ...notCapturedSection(
            Array.isArray(selection?.notCaptured) ? selection.notCaptured : [],
            selection?.notCapturedMore,
        ),
    );
    lines.push('', HOW_TO, '');
    return lines.join('\n');
}

/**
 * The sticky comment: the SHAs, a `Screen | Before | After` table with one link per captured PNG (an artifact URL of
 * this run), and the rows or variants that were not captured, with their reasons.
 */
export function renderComment({
    selection,
    before,
    after,
    links = {},
    meta: rawMeta,
    variants = PR_VARIANTS,
}) {
    const meta = parseMeta(rawMeta);
    const selected = (Array.isArray(selection?.selected) ? selection.selected : []).filter(
        isScreenId,
    );
    if (selected.length === 0) return renderNoScreensComment(selection, rawMeta);

    const artifactUrl = name => {
        const id = String(links?.[name] ?? '');
        return meta.runUrl && NUMERIC_ID.test(id) ? `${meta.runUrl}/artifacts/${id}` : null;
    };
    const notCaptured = [...(Array.isArray(selection?.notCaptured) ? selection.notCaptured : [])];
    const sides = { before, after };
    const rows = [];
    for (const id of selected) {
        for (const variant of variants) {
            const cells = {};
            for (const side of ['before', 'after']) {
                const state = variantState(sides[side], id, variant);
                if (state.kind === 'taken') {
                    const url = artifactUrl(pngArtifactName(side, id, variant));
                    cells[side] = url ? `[PNG](${url})` : 'not uploaded';
                    if (!url)
                        notCaptured.push({
                            id,
                            reason: `${variantLabel(variant)} (${side}): the PNG was not uploaded`,
                        });
                } else if (state.kind === 'new') {
                    cells[side] = 'new row';
                    if (side === 'before') notCaptured.push({ id, reason: REASON.newRow });
                    else notCaptured.push({ id, reason: 'not a manifest row of the PR head' });
                } else if (state.kind === 'no-variant') {
                    cells[side] = 'no variant';
                    if (side === 'after')
                        notCaptured.push({ id, reason: REASON.noVariant(variant) });
                } else if (state.kind === 'missing') {
                    cells[side] = 'missing';
                    notCaptured.push({
                        id,
                        reason: `${variantLabel(variant)} (${side})`,
                        detail: state.reason,
                    });
                } else {
                    cells[side] = 'failed';
                }
            }
            rows.push(`| \`${id}\` ${variantLabel(variant)} | ${cells.before} | ${cells.after} |`);
        }
    }

    const run = meta.runUrl ? ` ([run](${meta.runUrl}))` : '';
    const lines = [
        COMMENT_MARKER,
        '### Screen capture',
        '',
        `Before: \`${shortSha(meta.beforeSha)}\` (merge base) · After: \`${shortSha(meta.afterSha)}\` (PR head)${run}`,
    ];
    for (const [side, index, result] of [
        ['before', before, meta.beforeResult],
        ['after', after, meta.afterResult],
    ]) {
        if (!index)
            lines.push(
                '',
                `${sideProblem(side, result)}${meta.runUrl ? `; see the [run](${meta.runUrl})` : ''}.`,
            );
    }
    lines.push(
        '',
        'Each link opens one PNG (an artifact of this run, kept 7 days; sign in to GitHub).',
        '',
        '| Screen | Before | After |',
        '| --- | --- | --- |',
        ...rows,
    );
    lines.push(...notCapturedSection(notCaptured, selection?.notCapturedMore));
    lines.push('', HOW_TO, '');
    return lines.join('\n');
}

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const readOptionalJson = path => (path && existsSync(path) ? readJson(path) : null);

/** `--name value` pairs of the CLI. */
export function parseArguments(argv) {
    const options = {};
    for (let index = 0; index < argv.length; index += 2) {
        const name = argv[index];
        if (!name?.startsWith('--') || argv[index + 1] === undefined)
            throw new Error(`Expected --name value pairs, got '${name ?? ''}'`);
        options[name.slice(2)] = argv[index + 1];
    }
    return options;
}

export function main(
    argv = process.argv.slice(2),
    { write = text => process.stdout.write(text) } = {},
) {
    const [command, ...rest] = argv;
    const options = parseArguments(rest);
    if (command === 'select') {
        if (!options.files || !options.body) throw new Error('select needs --files and --body');
        const changedFiles = readFileSync(options.files, 'utf8')
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0);
        const prBody = readFileSync(options.body, 'utf8');
        // An edit (`--previous-body`) counts only when it changes the Screens: line; otherwise the run
        // does nothing, and the comment of the last run stays.
        if (
            options['previous-body'] &&
            sameScreensLine(readFileSync(options['previous-body'], 'utf8'), prBody)
        ) {
            write(
                `${JSON.stringify({ source: 'none', selected: [], notCaptured: [], notCapturedMore: 0, unchanged: true })}\n`,
            );
            return;
        }
        const selection = selectScreens({
            changedFiles,
            prBody,
            manifest: readJson(options.manifest ?? MANIFEST_PATH),
            map: readJson(options.map ?? MAP_PATH),
        });
        write(`${JSON.stringify({ ...selection, unchanged: false })}\n`);
        return;
    }
    if (command === 'comment') {
        if (!options.selection || !options.meta)
            throw new Error('comment needs --selection and --meta');
        write(
            renderComment({
                selection: readJson(options.selection),
                before: readOptionalJson(options.before),
                after: readOptionalJson(options.after),
                links: readOptionalJson(options.links) ?? {},
                meta: readJson(options.meta),
            }),
        );
        return;
    }
    throw new Error(`Unknown command '${command ?? ''}': expected select or comment`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    try {
        main();
    } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
    }
}
