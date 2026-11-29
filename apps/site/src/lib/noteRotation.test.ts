import { describe, expect, test } from 'vitest';

import { NOTE_MS, showNote, startNoteRotation } from './noteRotation';

// #217 block 2B on phones: one note at a time, the next two for 4 s each, then back to the first,
// one cycle; nothing moves under `prefers-reduced-motion`.
const notes = () => {
    const list = [{ hidden: false }, { hidden: true }, { hidden: true }];

    return { list, root: { querySelectorAll: () => list } };
};

const visible = (list: readonly { hidden: boolean }[]) =>
    list.flatMap((note, index) => (note.hidden ? [] : [index]));

describe('note rotation', () => {
    test('shows one note at a time', () => {
        const { list, root } = notes();

        showNote(root, 2);
        expect(visible(list)).toEqual([2]);
    });

    test('runs one cycle of 4 s per note and ends on the first', () => {
        const { list, root } = notes();
        const timers: [() => void, number][] = [];

        expect(
            startNoteRotation(root, {
                reducedMotion: false,
                schedule: (callback, delay) => timers.push([callback, delay]),
            }),
        ).toBe(true);
        expect(timers.map(([, delay]) => delay)).toEqual([NOTE_MS, NOTE_MS * 2, NOTE_MS * 3]);
        expect(NOTE_MS).toBe(4000);
        const shown = timers.map(([callback]) => {
            callback();
            return visible(list);
        });

        expect(shown).toEqual([[1], [2], [0]]);
    });

    test('does nothing under reduced motion', () => {
        const { list, root } = notes();
        const timers: unknown[] = [];

        expect(
            startNoteRotation(root, {
                reducedMotion: true,
                schedule: (callback, delay) => timers.push([callback, delay]),
            }),
        ).toBe(false);
        expect(timers).toEqual([]);
        expect(visible(list)).toEqual([0]);
    });
});
