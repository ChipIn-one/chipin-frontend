import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { Tooltip } from './Tooltip';

const ICON = 'copy';

test('shows on keyboard focus and keeps the button its own name', async () => {
    const user = userEvent.setup();
    render(
        <Tooltip content="Copy invite link">
            <button type="button" aria-label="Copy invite link">
                {ICON}
            </button>
        </Tooltip>,
    );

    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.tab();

    expect(screen.getByRole('tooltip').textContent).toBe('Copy invite link');
    expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
});

test('a touch press does not open it', async () => {
    const user = userEvent.setup();
    render(
        <Tooltip content="Copy invite link">
            <button type="button" aria-label="Copy invite link">
                {ICON}
            </button>
        </Tooltip>,
    );

    await user.pointer({
        keys: '[TouchA]',
        target: screen.getByRole('button', { name: 'Copy invite link' }),
    });

    expect(screen.queryByRole('tooltip')).toBeNull();
});
