// GRP-019: a cover chunk that fails to load (a 404 after a deploy, offline before the precache)
// drops only the art; the band stays and nothing throws to the route error view.
import { render, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { DefaultGroupCover } from './DefaultGroupCover';

vi.mock('@chipin/tokens/assets/illustrations/cover-trip.svg?react', () => {
    throw new Error('Failed to fetch dynamically imported module');
});

test('GRP-019 a rejected cover import keeps the band, renders no art and throws nothing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { container } = render(
        <div data-testid="page">
            <DefaultGroupCover type="TRIP" />
        </div>,
    );
    const band = container.querySelector<HTMLElement>('[data-cover-type]');

    expect(band?.dataset.coverType).toBe('TRIP');
    // The boundary caught the failed import (React reports it), the band is still there.
    await waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(container.querySelector('[data-cover-type="TRIP"]')).toBe(band);
    expect(band?.style.getPropertyValue('--_band')).toBe('var(--cp-avatar-blue-surface)');
    expect(band?.querySelector('svg')).toBeNull();
    consoleError.mockRestore();
});
