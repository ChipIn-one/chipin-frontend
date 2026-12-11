// The one command syntax of the promote tool (§6.2, review r3 N2):
//   npm run release:promote -- <tag> [--run <id>] [--targets app|site]
//       [--rehearsal | --cutover | --verify | --reanchor app|site|www] [--records]
//       [--kind release|rollback] [--accept-drift]
// The tag always comes first. Without --targets all three prod Workers are targets.

import { PRODUCTION_WORKERS, SHORT_NAMES, TAG_PATTERN, TARGET_WORKERS } from './config.mjs';

const RUN_ID = /^[1-9][0-9]{0,15}$/u;

export const USAGE =
    'npm run release:promote -- <tag> [--run <id>] [--targets app|site] ' +
    '[--rehearsal | --cutover | --verify | --reanchor app|site|www] [--records] ' +
    '[--kind release|rollback] [--accept-drift]';

/**
 * Parses the arguments into `{ tag, run, targets, targetsInput, mode, records, kind, acceptDrift, reanchor }`.
 * `mode` is `promote`, `rehearsal`, `cutover`, `verify` or `reanchor`; `targets` lists Worker names in the promote
 * order; `targetsInput` is the `targets` value of release-after-promote.yml (`app`, `site` or `app+site`).
 */
export const parseArgs = argv => {
    const [tag, ...rest] = argv;
    if (typeof tag !== 'string' || !TAG_PATTERN.test(tag)) {
        throw new Error(`The first argument must be the tag vX.Y.Z\nUsage: ${USAGE}`);
    }
    const options = { run: null, targets: null, modes: [], records: false, kind: null };
    options.acceptDrift = false;
    options.reanchor = null;
    const seen = new Set();
    const value = (flag, index) => {
        const next = rest[index + 1];
        if (next === undefined || next.startsWith('--'))
            throw new Error(`${flag} needs a value\nUsage: ${USAGE}`);
        return next;
    };
    for (let index = 0; index < rest.length; index += 1) {
        const flag = rest[index];
        if (seen.has(flag)) throw new Error(`${flag} is given twice`);
        seen.add(flag);
        switch (flag) {
            case '--run':
                options.run = value(flag, index);
                index += 1;
                if (!RUN_ID.test(options.run))
                    throw new Error(`--run ${options.run} is not a run id`);
                break;
            case '--targets':
                options.targets = value(flag, index);
                index += 1;
                if (options.targets !== 'app' && options.targets !== 'site') {
                    throw new Error(`--targets must be app or site, not ${options.targets}`);
                }
                break;
            case '--rehearsal':
            case '--cutover':
            case '--verify':
                options.modes.push(flag.slice(2));
                break;
            case '--reanchor':
                options.reanchor = value(flag, index);
                index += 1;
                if (!Object.hasOwn(SHORT_NAMES, options.reanchor)) {
                    throw new Error(`--reanchor must be app, site or www, not ${options.reanchor}`);
                }
                options.modes.push('reanchor');
                break;
            case '--records':
                options.records = true;
                break;
            case '--kind':
                options.kind = value(flag, index);
                index += 1;
                if (!['release', 'rollback', 'cutover'].includes(options.kind)) {
                    throw new Error(
                        `--kind must be release or rollback (cutover only with --verify --records), not ${options.kind}`,
                    );
                }
                break;
            case '--accept-drift':
                options.acceptDrift = true;
                break;
            default:
                throw new Error(`Unknown argument ${JSON.stringify(flag)}\nUsage: ${USAGE}`);
        }
    }
    if (options.modes.length > 1) {
        throw new Error('--rehearsal, --cutover, --verify and --reanchor exclude each other');
    }
    const mode = options.modes[0] ?? 'promote';
    if (options.records && mode !== 'verify') throw new Error('--records needs --verify');
    if (mode === 'reanchor') {
        if (options.targets) throw new Error('--reanchor names its one Worker; drop --targets');
        if (options.kind) throw new Error('--reanchor takes no --kind');
        if (options.acceptDrift) {
            throw new Error('--accept-drift does not apply to --reanchor (review r8 Nit 6)');
        }
    }
    if (mode === 'rehearsal' && options.targets) {
        // The rehearsal prints the new baseline of all three Workers, so all three are targets (review L7).
        throw new Error('--rehearsal promotes all three Workers; drop --targets');
    }
    if (options.kind === 'cutover' && !options.records) {
        throw new Error('--kind cutover exists only for --verify --records');
    }
    if (options.kind && mode !== 'promote' && !options.records) {
        throw new Error(`--kind applies to a promote or to --verify --records, not to --${mode}`);
    }
    const targetsInput = options.targets ?? 'app+site';
    return {
        tag,
        run: options.run,
        targets: [...TARGET_WORKERS[targetsInput]],
        targetsInput,
        explicitTargets: options.targets !== null,
        mode,
        records: options.records,
        kind: options.kind,
        acceptDrift: options.acceptDrift,
        reanchor: options.reanchor ? SHORT_NAMES[options.reanchor] : null,
    };
};

/** The Workers that are not targets, in the promote order. */
export const nonTargets = targets => PRODUCTION_WORKERS.filter(worker => !targets.includes(worker));
