import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { XIcon } from 'lucide-react';
import { Link, MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import { IconButton, type IconButtonVariant } from './IconButton';

const VARIANTS: IconButtonVariant[] = ['ghost', 'neutral-soft', 'on-media'];

test.each(VARIANTS)('renders the %s variant as a named native button', variant => {
    render(
        <IconButton variant={variant} aria-label="Close">
            <XIcon />
        </IconButton>,
    );

    const button = screen.getByRole('button', { name: 'Close' });

    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-variant')).toBe(variant);
});

test('defaults to ghost', () => {
    render(
        <IconButton aria-label="Close">
            <XIcon />
        </IconButton>,
    );

    expect(screen.getByRole('button', { name: 'Close' }).getAttribute('data-variant')).toBe(
        'ghost',
    );
});

test('defaults to md and marks sm (a 36 circle in the 44 hit, #450)', () => {
    render(
        <>
            <IconButton aria-label="Close">
                <XIcon />
            </IconButton>
            <IconButton size="sm" variant="neutral-soft" aria-label="Search">
                <XIcon />
            </IconButton>
        </>,
    );

    expect(screen.getByRole('button', { name: 'Close' }).dataset.size).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Search' }).dataset.size).toBe('sm');
});

test('requires an aria-label in its type', () => {
    render(
        // @ts-expect-error an icon-only control always has a translated name
        <IconButton>
            <XIcon />
        </IconButton>,
    );

    expect(screen.getByRole('button')).toBeTruthy();
});

test('asChild may take its name from the child instead of an aria-label', () => {
    render(
        <IconButton asChild variant="neutral-soft">
            <label>
                <XIcon aria-hidden />
                <input type="file" aria-label="Choose a cover" />
            </label>
        </IconButton>,
    );

    expect(screen.getByLabelText('Choose a cover').getAttribute('type')).toBe('file');
});

test('disabled ignores clicks', async () => {
    const onClick = vi.fn();
    render(
        <IconButton aria-label="Close" disabled onClick={onClick}>
            <XIcon />
        </IconButton>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClick).not.toHaveBeenCalled();
});

test('asChild renders a router link with the icon button look', () => {
    render(
        <MemoryRouter>
            <IconButton asChild aria-label="Back">
                <Link to="/dashboard">
                    <XIcon />
                </Link>
            </IconButton>
        </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'Back' });

    expect(link.getAttribute('href')).toBe('/dashboard');
    expect(link.getAttribute('data-variant')).toBe('ghost');
    expect(link.hasAttribute('type')).toBe(false);
});
