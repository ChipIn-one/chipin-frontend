import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import {
    BalanceHeaderSkeleton,
    CardSkeleton,
    RowSkeleton,
    SkeletonBlock,
    SkeletonGroup,
} from './Skeleton';

const LABEL = 'Loading activity';

// The reduced-motion rule of Skeleton.module.css is checked in config/skeleton-motion.test.mjs:
// the app tests do not load CSS.
describe('DSH-023 skeleton', () => {
    test('the container is busy and labelled; every block is hidden', () => {
        const { container } = render(
            <SkeletonGroup label={LABEL}>
                <BalanceHeaderSkeleton />
                <CardSkeleton />
                <RowSkeleton leading="tile" hasTrailing />
                <SkeletonBlock shape="chip" />
            </SkeletonGroup>,
        );

        const group = screen.getByRole('status', { name: LABEL });
        expect(group.getAttribute('aria-busy')).toBe('true');

        const blocks = container.querySelectorAll('[data-skeleton-block]');
        expect(blocks.length).toBeGreaterThan(0);
        blocks.forEach(block => {
            expect(block.getAttribute('aria-hidden')).toBe('true');
        });
    });

    test('a block takes its width share', () => {
        const { container } = render(<SkeletonBlock width="60%" />);

        const block = container.querySelector<HTMLElement>('[data-skeleton-block]');
        expect(block?.style.getPropertyValue('--_width')).toBe('60%');
    });
});
