import { describe, expect, test } from 'vitest';

import { buttonStates, nearestSlide, positionText, scrollBehavior, stepSlide } from './painSlider';

// SITE-012 (#1048): the phone slider of the home page situations.
describe('SITE-012 painSlider', () => {
    const starts = [0, 300, 600, 900];

    test('the current slide is the one whose start is nearest the scroll position', () => {
        expect(nearestSlide(0, starts)).toBe(0);
        expect(nearestSlide(140, starts)).toBe(0);
        expect(nearestSlide(160, starts)).toBe(1);
        expect(nearestSlide(880, starts)).toBe(3);
        expect(nearestSlide(2000, starts)).toBe(3);
        expect(nearestSlide(10, [])).toBe(0);
    });

    test('the buttons step one slide and stop at either end', () => {
        expect(stepSlide(0, 1, 4)).toBe(1);
        expect(stepSlide(3, 1, 4)).toBe(3);
        expect(stepSlide(0, -1, 4)).toBe(0);
        expect(stepSlide(2, -1, 4)).toBe(1);
    });

    test('the status says which slide of how many', () => {
        expect(positionText('{{current}} of {{total}}', 1, 4)).toBe('2 of 4');
        expect(positionText('{{current}} из {{total}}', 0, 4)).toBe('1 из 4');
    });

    test('the buttons are marked disabled at either end, both on a single slide', () => {
        expect(buttonStates(0, 4)).toEqual({ prev: true, next: false });
        expect(buttonStates(2, 4)).toEqual({ prev: false, next: false });
        expect(buttonStates(3, 4)).toEqual({ prev: false, next: true });
        expect(buttonStates(0, 1)).toEqual({ prev: true, next: true });
    });

    test('reduced motion turns smooth scrolling off', () => {
        expect(scrollBehavior(true)).toBe('auto');
        expect(scrollBehavior(false)).toBe('smooth');
    });
});
