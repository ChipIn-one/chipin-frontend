import { describe, expect, test } from 'vitest';

import { leavesMenu } from './languageMenu';

// #217 review: a click on the dropdown's own button or padding must not count as focus leaving it
// (Safari and Firefox on macOS move focus to the body on a button click), so the button can close
// the dropdown; tabbing to an element outside closes it.
const inside = 'link in the menu';
const outside = 'link after the menu';
const root = { contains: (node: string) => node === inside };

describe('leavesMenu', () => {
    test('focus on an element outside the menu leaves it', () => {
        expect(leavesMenu({ pressing: false, root, focused: outside })).toBe(true);
    });

    test('focus that stays inside the menu does not', () => {
        expect(leavesMenu({ pressing: false, root, focused: inside })).toBe(false);
    });

    test('a press inside the menu does not, even with focus on the body', () => {
        expect(leavesMenu({ pressing: true, root, focused: outside })).toBe(false);
        expect(leavesMenu({ pressing: true, root, focused: null })).toBe(false);
    });

    test('focus lost to nothing without a press leaves it', () => {
        expect(leavesMenu({ pressing: false, root, focused: null })).toBe(true);
    });
});
