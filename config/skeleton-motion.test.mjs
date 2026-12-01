import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

// DSH-023 (#1016): a loading skeleton is static when the person asked for reduced motion. The app
// tests do not load CSS, so the rule of the skeleton primitives is read from the source here.
const SKELETON_CSS = resolve(
    import.meta.dirname,
    '../apps/app/src/basics/skeleton/Skeleton.module.css',
);

describe('DSH-023 skeleton motion', () => {
    const css = readFileSync(SKELETON_CSS, 'utf8');

    test('a block pulses by default', () => {
        expect(css).toMatch(/\.block\s*\{[^}]*animation:\s*pulse/);
    });

    test('the pulse stops under prefers-reduced-motion: reduce', () => {
        expect(css).toMatch(
            /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.block\s*\{\s*animation: none;\s*\}/,
        );
    });
});
