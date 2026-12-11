import { describe, expect, it } from 'vitest';

import { parseArgs } from './args.mjs';

describe('release:promote syntax (review r3 N2)', () => {
    it('takes the tag first; without --targets all three Workers are targets', () => {
        expect(parseArgs(['v1.2.3'])).toMatchObject({
            tag: 'v1.2.3',
            mode: 'promote',
            targets: ['chipin-app', 'chipin-site', 'chipin-www'],
            targetsInput: 'app+site',
            explicitTargets: false,
        });
        expect(parseArgs(['v1.2.3', '--targets', 'site', '--run', '42'])).toMatchObject({
            targets: ['chipin-site', 'chipin-www'],
            targetsInput: 'site',
            run: '42',
        });
    });

    it.each([
        [['--verify', 'v1.2.3'], /first argument must be the tag/u],
        [['1.2.3'], /first argument must be the tag/u],
        [['v1.2.3', '--targets', 'www'], /app or site/u],
        [['v1.2.3', '--run', 'abc'], /not a run id/u],
        [['v1.2.3', '--verify', '--cutover'], /exclude each other/u],
        [['v1.2.3', '--records'], /--records needs --verify/u],
        [['v1.2.3', '--reanchor', 'api'], /app, site or www/u],
        [['v1.2.3', '--reanchor', 'app', '--accept-drift'], /does not apply to --reanchor/u],
        [['v1.2.3', '--reanchor', 'app', '--targets', 'app'], /drop --targets/u],
        [['v1.2.3', '--kind', 'cutover'], /only for --verify --records/u],
        [['v1.2.3', '--rehearsal', '--kind', 'release'], /not to --rehearsal/u],
        [['v1.2.3', '--rehearsal', '--targets', 'app'], /--rehearsal promotes all three Workers/u],
        [['v1.2.3', '--kind', 'deploy'], /cutover only with --verify --records/u],
        [['v1.2.3', '--verify', '--verify'], /given twice/u],
        [['v1.2.3', '--force'], /Unknown argument/u],
    ])('refuses %j', (argv, message) => {
        expect(() => parseArgs(argv)).toThrow(message);
    });

    it('accepts the records-only and re-anchor forms of the spec', () => {
        expect(
            parseArgs([
                'v1.2.3',
                '--run',
                '7',
                '--verify',
                '--records',
                '--targets',
                'site',
                '--kind',
                'rollback',
            ]),
        ).toMatchObject({ mode: 'verify', records: true, kind: 'rollback', targetsInput: 'site' });
        expect(parseArgs(['v1.2.3', '--reanchor', 'www'])).toMatchObject({
            mode: 'reanchor',
            reanchor: 'chipin-www',
        });
    });
});
