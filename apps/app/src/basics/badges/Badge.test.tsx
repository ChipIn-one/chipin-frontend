// #1013: Badge presets in one size (20): neutral, success, danger, warning, info, solo.
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { Badge, type BadgeVariant } from './Badge';

import styles from './Badge.module.css';

const OWNER = 'Owner';
const PAID = 'Paid';
const SOLO = 'Solo';

const VARIANTS: BadgeVariant[] = ['neutral', 'success', 'danger', 'warning', 'info', 'solo'];

test.each(VARIANTS)('the %s preset is the one badge size with its variant', variant => {
    render(<Badge variant={variant}>{variant}</Badge>);

    const badge = screen.getByText(variant);

    expect(badge.tagName).toBe('SPAN');
    expect(badge.className).toContain(styles.root);
    expect(badge.dataset.variant).toBe(variant);
});

test('neutral is the default preset', () => {
    render(<Badge>{OWNER}</Badge>);

    expect(screen.getByText('Owner').dataset.variant).toBe('neutral');
});

test('the word is the content: a badge only labels, it is not a control', () => {
    render(<Badge variant="success">{PAID}</Badge>);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Paid').getAttribute('role')).toBeNull();
});

test('keeps a caller class and attributes next to its own', () => {
    render(
        <Badge className="caller" data-testid="badge">
            {SOLO}
        </Badge>,
    );

    const badge = screen.getByTestId('badge');

    expect(badge.className).toContain('caller');
    expect(badge.className).toContain(styles.root);
});
