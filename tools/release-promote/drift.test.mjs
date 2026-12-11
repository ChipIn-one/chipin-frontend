import { describe, expect, it } from 'vitest';

import { checkHistory, findAnchor, parseBaseline, parseReanchor } from './drift.mjs';
import { parseReceiptPayload } from './receipts.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const deployment = (n, version, createdOn, author = 'owner@example.com') => ({
    id: id(n),
    createdOn,
    author,
    versions: [{ id: id(version), percentage: 100 }],
});
const noQ14 = {
    ownerAuthor: null,
    releaseAuthor: null,
    ciAuthors: [],
    sameVersionDeployIsNew: true,
};
const WORKERS = ['chipin-app', 'chipin-site', 'chipin-www'];

const stateWith = ({ baseline = null, reanchor = {}, known = [] } = {}) => ({
    receipts: { carryForward: null, valid: [] },
    baseline,
    reanchor,
    known: Object.fromEntries(WORKERS.map(worker => [worker, new Set(known.map(id))])),
});

describe('anchor and history rule (§6.2, review r6 Nit 1, r7 SF-2)', () => {
    const listing = [deployment(1, 101, 1000), deployment(2, 102, 2000), deployment(3, 103, 3000)];

    it('includes the anchor deployment itself in the history', () => {
        const state = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(2) } },
            known: [102, 103],
        });
        expect(checkHistory('chipin-app', listing, state, noQ14).problems).toEqual([]);
        const unknownAnchor = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(2) } },
            known: [103],
        });
        expect(checkHistory('chipin-app', listing, unknownAnchor, noQ14).problems).toEqual([
            expect.stringMatching(/unknown version 00000000-0000-4000-8000-000000000102/u),
        ]);
    });

    it('takes a re-anchor entry only when Cloudflare created it later; ignores ids not on that Worker', () => {
        const later = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(1) } },
            reanchor: { 'chipin-app': { deployment_id: id(3) } },
        });
        expect(findAnchor('chipin-app', listing, later)).toMatchObject({
            anchor: { id: id(3) },
            source: 'WORKERS_DRIFT_REANCHOR',
        });
        const earlier = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(2) } },
            reanchor: { 'chipin-app': { deployment_id: id(1) } },
        });
        expect(findAnchor('chipin-app', listing, earlier).anchor.id).toBe(id(2));
        const foreign = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(2) } },
            reanchor: { 'chipin-app': { deployment_id: id(99) } },
        });
        expect(findAnchor('chipin-app', listing, foreign)).toMatchObject({
            anchor: { id: id(2) },
            missing: [id(99)],
        });
    });

    it('fails closed when the listing does not reach the anchor or no anchor is left', () => {
        const gone = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(50) } },
            known: [101, 102, 103],
        });
        expect(checkHistory('chipin-app', listing, gone, noQ14).problems).toEqual([
            expect.stringMatching(/does not reach the anchor/u),
        ]);
        expect(
            checkHistory('chipin-app', listing, stateWith({ known: [101] }), noQ14).problems,
        ).toEqual([expect.stringMatching(/no anchor/u)]);
    });

    it('flags a CI-token author when Q14 holds', () => {
        const state = stateWith({
            baseline: { 'chipin-app': { deployment_id: id(1) } },
            known: [101, 102, 103],
        });
        const ci = [deployment(1, 101, 1000), deployment(2, 102, 2000, 'ci@release')];
        expect(
            checkHistory('chipin-app', ci, state, { ...noQ14, ciAuthors: ['ci@release'] }).problems,
        ).toEqual([expect.stringMatching(/authored by a CI token/u)]);
    });
});

describe('strict variable and payload parsing', () => {
    const baseline = Object.fromEntries(
        WORKERS.map((worker, n) => [worker, { version_id: id(n), deployment_id: id(n + 10) }]),
    );

    it('parses WORKERS_DRIFT_BASELINE and WORKERS_DRIFT_REANCHOR shapes only', () => {
        expect(parseBaseline(JSON.stringify(baseline))).toEqual(baseline);
        expect(() =>
            parseBaseline(JSON.stringify({ ...baseline, 'chipin-api': baseline['chipin-app'] })),
        ).toThrow(/not a prod Worker/u);
        expect(() =>
            parseBaseline(JSON.stringify({ 'chipin-app': baseline['chipin-app'] })),
        ).toThrow(/chipin-site/u);
        const entry = {
            deployment_id: id(3),
            set_at: '2026-12-10T00:00:00.000Z',
            incomplete: false,
            skipped: [],
        };
        expect(parseReanchor(JSON.stringify({ 'chipin-www': entry }))).toEqual({
            'chipin-www': entry,
        });
        expect(() =>
            parseReanchor(JSON.stringify({ 'chipin-www': { ...entry, note: 'x' } })),
        ).toThrow(/has keys/u);
    });

    it('parses the app receipt payload with all three Workers and refuses extra keys', () => {
        const sha = 'c'.repeat(40);
        const workers = Object.fromEntries(
            WORKERS.map((worker, n) => [
                worker,
                {
                    version_id: id(n),
                    tag: 'v1.2.0',
                    sha,
                    release_run_id: '200',
                    cloudflare_deployment_id: id(n + 10),
                    index_sha256: worker === 'chipin-www' ? null : 'a'.repeat(64),
                },
            ]),
        );
        const payload = {
            run_id: '600',
            path: '.github/workflows/release-after-promote.yml',
            kind: 'release',
            targets: 'app+site',
            tag: 'v1.2.0',
            sha,
            workers,
            reanchored: {},
        };
        expect(parseReceiptPayload(JSON.stringify(payload))).toEqual(payload);
        expect(() => parseReceiptPayload({ ...payload, extra: 1 })).toThrow(/has keys/u);
        expect(() => parseReceiptPayload({ ...payload, tag: 'v1.1.0' })).toThrow(/not the app's/u);
        expect(() => parseReceiptPayload({ ...payload, kind: 'hotfix' })).toThrow(/kind/u);
    });
});
