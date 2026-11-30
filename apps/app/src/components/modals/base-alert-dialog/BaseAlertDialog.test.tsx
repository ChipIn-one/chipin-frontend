import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { BaseAlertDialog } from './BaseAlertDialog';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const createDeferredAction = () => {
    let resolveAction: (() => void) | undefined;
    let rejectAction: ((reason?: unknown) => void) | undefined;
    const promise = new Promise<void>((resolve, reject) => {
        resolveAction = resolve;
        rejectAction = reject;
    });

    return {
        promise,
        reject: (reason?: unknown) => rejectAction?.(reason),
        resolve: () => resolveAction?.(),
    };
};

interface HarnessProps {
    onAction: () => Promise<void>;
}

const AlertDialogHarness = ({ onAction }: HarnessProps) => {
    const [isOpened, setIsOpened] = useState(true);

    return (
        <BaseAlertDialog
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            title="Remove item"
            description="This action cannot be undone."
            actionLabel="Remove"
            actionColor={PROP_COLOR.danger}
            onAction={onAction}
        />
    );
};

test('keeps a destructive alert open and disables its actions until the request succeeds', () => {
    const action = createDeferredAction();
    const user = userEvent.setup();

    render(<AlertDialogHarness onAction={() => action.promise} />);

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'buttons.close' })).toBeNull();

    return user.click(screen.getByRole('button', { name: 'Remove' })).then(() => {
        expect(screen.getByRole('alertdialog')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'buttons.cancel' })).toHaveProperty(
            'disabled',
            true,
        );
        // The busy action stays focusable: aria-disabled, not a native disabled.
        expect(screen.getByRole('button', { name: 'Remove' }).getAttribute('aria-disabled')).toBe(
            'true',
        );

        action.resolve();

        return waitFor(() => {
            expect(screen.queryByRole('alertdialog')).toBeNull();
        });
    });
});

test('leaves a destructive alert open when the request fails', () => {
    const action = createDeferredAction();
    const user = userEvent.setup();

    render(<AlertDialogHarness onAction={() => action.promise} />);

    return user.click(screen.getByRole('button', { name: 'Remove' })).then(() => {
        action.reject(new Error('Request failed'));

        return waitFor(() => {
            expect(screen.getByRole('alertdialog')).toBeTruthy();
            expect(screen.getByRole('button', { name: 'Remove' })).toHaveProperty(
                'disabled',
                false,
            );
        });
    });
});

test('#1010 an idle confirm closes with Escape like Cancel', () => {
    const user = userEvent.setup();
    const onAction = vi.fn(() => Promise.resolve());

    render(<AlertDialogHarness onAction={onAction} />);

    return user.keyboard('{Escape}').then(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(onAction).not.toHaveBeenCalled();
    });
});

test('does not dismiss a destructive alert with Escape during the request', () => {
    const action = createDeferredAction();
    const user = userEvent.setup();

    render(<AlertDialogHarness onAction={() => action.promise} />);

    return user
        .click(screen.getByRole('button', { name: 'Remove' }))
        .then(() => user.keyboard('{Escape}'))
        .then(() => {
            expect(screen.getByRole('alertdialog')).toBeTruthy();

            action.resolve();

            return waitFor(() => {
                expect(screen.queryByRole('alertdialog')).toBeNull();
            });
        });
});

test('#1010 a destructive confirm keeps Cancel next to the action, Cancel first in the Tab order', () => {
    render(<AlertDialogHarness onAction={() => Promise.resolve()} />);

    // From sm Cancel sits left of the action, as in the DOM; on phone CSS draws the action first.
    const buttons = screen.getAllByRole('button').map(button => button.textContent);

    expect(buttons).toEqual(['buttons.cancel', 'Remove']);
});

const LoadingHarness = ({ onAction }: HarnessProps) => {
    const [isOpened, setIsOpened] = useState(true);

    return (
        <BaseAlertDialog
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            title="Remove item"
            description="This action cannot be undone."
            actionLabel="Remove"
            actionColor={PROP_COLOR.danger}
            isActionLoading={false}
            onAction={onAction}
        />
    );
};

test('#1010 with a controlled loading flag it still closes after success and stays open on error', async () => {
    const user = userEvent.setup();
    const failing = render(<LoadingHarness onAction={() => Promise.reject(new Error('failed'))} />);

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
        expect(screen.getByRole('button', { name: 'buttons.cancel' })).toHaveProperty(
            'disabled',
            false,
        ),
    );
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    failing.unmount();

    render(<LoadingHarness onAction={() => Promise.resolve()} />);
    await user.click(screen.getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});
