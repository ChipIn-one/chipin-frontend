import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlusIcon } from 'lucide-react';
import { expect, test, vi } from 'vitest';

import { Fab } from './Fab';

test('is a named icon-only button that takes clicks', async () => {
    const onClick = vi.fn();
    render(<Fab aria-label="Add expense" icon={<PlusIcon />} onClick={onClick} />);

    const fab = screen.getByRole('button', { name: 'Add expense' });
    await userEvent.click(fab);

    expect(fab.getAttribute('type')).toBe('button');
    expect(fab.textContent).toBe('');
    expect(fab.getAttribute('data-hidden')).toBe('false');
    expect(onClick).toHaveBeenCalledOnce();
});

test('marks the hidden-on-scroll state', () => {
    render(<Fab aria-label="Add expense" icon={<PlusIcon />} isHidden />);

    expect(
        screen
            .getByRole('button', { name: 'Add expense', hidden: true })
            .getAttribute('data-hidden'),
    ).toBe('true');
});
