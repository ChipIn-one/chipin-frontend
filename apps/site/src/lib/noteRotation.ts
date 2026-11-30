// The phone notes of the home page (#217 block 2B): one note at a time, the next two for 4 s each,
// then back to the first, once. Nothing changes under `prefers-reduced-motion`; the first note is
// shown by the HTML, so without JavaScript the block is complete as well.

/** How long each note stays. */
const NOTE_MS = 4000;
/** The note indexes after the first one, in order; the cycle ends on the first. */
const SEQUENCE = [1, 2, 0] as const;

interface NoteList {
    querySelectorAll: (selectors: string) => ArrayLike<{ hidden: boolean }>;
}

type Schedule = (callback: () => void, delay: number) => unknown;

/** Shows only the note at `index`. */
const showNote = (root: NoteList, index: number): void => {
    Array.from(root.querySelectorAll('[data-note]')).forEach((note, position) => {
        note.hidden = position !== index;
    });
};

/** Schedules the one cycle; returns whether it was scheduled (not under reduced motion). */
const startNoteRotation = (
    root: NoteList,
    {
        reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        schedule = (callback, delay) => window.setTimeout(callback, delay),
    }: { reducedMotion?: boolean; schedule?: Schedule } = {},
): boolean => {
    if (reducedMotion) {
        return false;
    }
    SEQUENCE.forEach((index, step) => {
        schedule(() => showNote(root, index), NOTE_MS * (step + 1));
    });
    return true;
};

export { NOTE_MS, showNote, startNoteRotation };
