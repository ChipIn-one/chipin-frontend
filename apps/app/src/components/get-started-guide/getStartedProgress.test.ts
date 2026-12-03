import { describe, expect, test } from 'vitest';

import { getStartedProgress } from './getStartedProgress';

describe('#1180 Get started progress from the data the app has', () => {
    test('no group: 0 of 3 (step 1 current)', () => {
        expect(getStartedProgress({ hasGroup: false })).toBe(0);
        // Without a group the member and expense facts do not matter.
        expect(getStartedProgress({ hasGroup: false, memberCount: 3, hasExpenses: true })).toBe(0);
    });

    test('a group with one member: 1 of 3 (waiting for someone to join)', () => {
        expect(getStartedProgress({ hasGroup: true, memberCount: 1 })).toBe(1);
        expect(getStartedProgress({ hasGroup: true, memberCount: 0 })).toBe(1);
    });

    test('two or more members and no expense: 2 of 3 (add the first expense)', () => {
        expect(getStartedProgress({ hasGroup: true, memberCount: 2 })).toBe(2);
        expect(getStartedProgress({ hasGroup: true, memberCount: 5, hasExpenses: false })).toBe(2);
    });

    test('any expense hides the guide', () => {
        expect(
            getStartedProgress({ hasGroup: true, memberCount: 2, hasExpenses: true }),
        ).toBeNull();
        expect(
            getStartedProgress({ hasGroup: true, memberCount: 1, hasExpenses: true }),
        ).toBeNull();
    });
});
