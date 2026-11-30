import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { FullScreenTask } from './FullScreenTask';

const NEW_GROUP = 'New group';

const Harness = ({ dirty = false }: { dirty?: boolean }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <button type="button" onClick={() => setIsOpen(true)}>
                {NEW_GROUP}
            </button>
            <FullScreenTask title="New group" open={isOpen} onOpenChange={setIsOpen} dirty={dirty}>
                <input aria-label="Group name" />
            </FullScreenTask>
        </>
    );
};

test('a controlled task is a 560 dialog from sm and returns the focus to its opener', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'New group' });

    await user.click(opener);
    const task = screen.getByRole('dialog', { name: 'New group' });
    expect(task.getAttribute('data-kind')).toBe('task');
    expect(task.getAttribute('data-size')).toBe('form-lg');

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
});

test('a dirty task asks to discard on Escape and stays open on Cancel', async () => {
    const user = userEvent.setup();
    render(<Harness dirty />);

    await user.click(screen.getByRole('button', { name: 'New group' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('dialog', { name: 'New group' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
});
