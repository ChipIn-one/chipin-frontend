import type { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, expect, test, vi } from 'vitest';

import { type SelfUser, usersKeys } from 'entities/users';
import { toast } from 'helpers/toast';
import { setupMswServer } from 'test/mswServer';
import { serveSelfUpdates, signInWithSelf } from 'test/selfUser';

import { AccountSection } from './AccountSection';

import 'i18n/index';

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() },
}));

const user = {
    id: 'user-1',
    email: 'user@example.com',
    displayName: 'Alex',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
} satisfies SelfUser;

const server = setupMswServer();
let client: QueryClient;
let updates: unknown[];

beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.dismiss).mockClear();
    client = signInWithSelf(user);
    updates = serveSelfUpdates(server, client);
});

/** The `{ label, onClick }` action of a mocked toast call (sonner also allows a node). */
const isToastAction = (action: unknown): action is { label: unknown; onClick: () => void } =>
    typeof action === 'object' &&
    action !== null &&
    'label' in action &&
    'onClick' in action &&
    typeof action.onClick === 'function';

const selfInCache = () => client.getQueryData<SelfUser>(usersKeys.self());

test('USR-095 gender is one segmented control that saves each value on tap, no page-level save', async () => {
    const interaction = userEvent.setup();

    render(<AccountSection isLoading={false} />);

    const group = screen.getByRole('radiogroup', { name: 'Gender' });
    const maleRadio = screen.getByRole('radio', { name: 'Male' });
    const femaleRadio = screen.getByRole('radio', { name: 'Female' });

    expect(group.getAttribute('aria-describedby')).toBe(
        screen.getByText('Gender only sets word forms, e.g. “added” in Russian.').id,
    );
    expect(maleRadio.getAttribute('aria-checked')).toBe('true');
    expect(femaleRadio.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();

    await interaction.click(femaleRadio);
    await waitFor(() => {
        expect(updates).toEqual([{ settings: { sex: 'female' } }]);
        expect(selfInCache()?.settings.sex).toBe('female');
        expect(femaleRadio.getAttribute('aria-checked')).toBe('true');
    });

    await interaction.click(maleRadio);
    await waitFor(() => {
        expect(updates).toEqual([{ settings: { sex: 'female' } }, { settings: { sex: 'male' } }]);
        expect(selfInCache()?.settings.sex).toBe('male');
        expect(maleRadio.getAttribute('aria-checked')).toBe('true');
    });
});

test('USR-096 a failed gender save reverts the control and its toast retries the save', async () => {
    const interaction = userEvent.setup();
    let isFailing = true;
    const bodies: unknown[] = [];

    server.use(
        http.patch('*/users/self', async ({ request }) => {
            bodies.push(await request.json());
            if (isFailing) {
                return HttpResponse.error();
            }
            return HttpResponse.json({
                ...client.getQueryData<SelfUser>(usersKeys.self()),
                isPremium: false,
            });
        }),
    );

    render(<AccountSection isLoading={false} />);

    await interaction.click(screen.getByRole('radio', { name: 'Female' }));
    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('radio', { name: 'Male' }).getAttribute('aria-checked')).toBe(
            'true',
        );
    });
    expect(selfInCache()?.settings.sex).toBe('male');

    const [message, options] = vi.mocked(toast.error).mock.calls[0] ?? [];
    const action = options?.action;

    expect(message).toBe('Couldn’t save. Check your connection.');
    expect(isToastAction(action) ? action.label : undefined).toBe('Retry');

    isFailing = false;
    act(() => {
        if (isToastAction(action)) {
            action.onClick();
        }
    });

    await waitFor(() => {
        expect(bodies).toEqual([{ settings: { sex: 'female' } }, { settings: { sex: 'female' } }]);
        expect(selfInCache()?.settings.sex).toBe('female');
        expect(screen.getByRole('radio', { name: 'Female' }).getAttribute('aria-checked')).toBe(
            'true',
        );
    });
});

/** PATCH /users/self failing while `isFailing()`; otherwise answering with the cached user. */
const servePatchFailingWhile = (isFailing: () => boolean): unknown[] => {
    const bodies: unknown[] = [];

    server.use(
        http.patch('*/users/self', async ({ request }) => {
            bodies.push(await request.json());
            if (isFailing()) {
                return HttpResponse.error();
            }
            return HttpResponse.json({
                ...client.getQueryData<SelfUser>(usersKeys.self()),
                isPremium: false,
            });
        }),
    );
    return bodies;
};

test('USR-096 a newer gender choice dismisses the failure toast and a stale Retry does not overwrite it', async () => {
    const interaction = userEvent.setup();
    let isFailing = true;
    const bodies = servePatchFailingWhile(() => isFailing);

    render(<AccountSection isLoading={false} />);

    await interaction.click(screen.getByRole('radio', { name: 'Female' }));
    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('radio', { name: 'Male' }).getAttribute('aria-checked')).toBe(
            'true',
        );
    });

    const [, options] = vi.mocked(toast.error).mock.calls[0] ?? [];
    const staleAction = options?.action;

    expect(options?.id).toBe('settings-sex-save');
    vi.mocked(toast.dismiss).mockClear();

    // A successful re-tap dismisses the "Couldn't save" toast.
    isFailing = false;
    await interaction.click(screen.getByRole('radio', { name: 'Female' }));
    await waitFor(() => {
        expect(selfInCache()?.settings.sex).toBe('female');
    });
    expect(toast.dismiss).toHaveBeenCalledWith('settings-sex-save');

    await interaction.click(screen.getByRole('radio', { name: 'Male' }));
    await waitFor(() => {
        expect(selfInCache()?.settings.sex).toBe('male');
    });

    // The old Retry (Female) must not overwrite the latest choice (Male).
    act(() => {
        if (isToastAction(staleAction)) {
            staleAction.onClick();
        }
    });

    expect(isToastAction(staleAction)).toBe(true);
    expect(bodies).toEqual([
        { settings: { sex: 'female' } },
        { settings: { sex: 'female' } },
        { settings: { sex: 'male' } },
    ]);
    expect(selfInCache()?.settings.sex).toBe('male');
    expect(toast.error).toHaveBeenCalledTimes(1);
});

test('USR-096 a save replaced while in flight shows no dead Retry when it fails after the newer tap', async () => {
    const interaction = userEvent.setup();
    const bodies: unknown[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstHeld = new Promise<void>(resolve => {
        releaseFirst = resolve;
    });

    server.use(
        http.patch('*/users/self', async ({ request }) => {
            bodies.push(await request.json());
            if (bodies.length === 1) {
                // A (Female) is held until after the second tap, then fails.
                await firstHeld;
                return HttpResponse.error();
            }
            return HttpResponse.json({
                ...client.getQueryData<SelfUser>(usersKeys.self()),
                isPremium: false,
            });
        }),
    );

    render(<AccountSection isLoading={false} />);

    await interaction.click(screen.getByRole('radio', { name: 'Female' }));
    await waitFor(() => {
        expect(bodies).toEqual([{ settings: { sex: 'female' } }]);
    });
    // B (Male) is queued behind A: there is no toast yet for it to dismiss.
    await interaction.click(screen.getByRole('radio', { name: 'Male' }));
    releaseFirst();

    await waitFor(() => {
        expect(bodies).toEqual([{ settings: { sex: 'female' } }, { settings: { sex: 'male' } }]);
        expect(selfInCache()?.settings.sex).toBe('male');
        expect(screen.getByRole('radio', { name: 'Male' }).getAttribute('aria-checked')).toBe(
            'true',
        );
    });
    expect(toast.error).not.toHaveBeenCalled();
});

test('USR-095 while loading the gender control shows no selected value', () => {
    render(<AccountSection isLoading />);

    for (const radio of screen.getAllByRole('radio')) {
        expect(radio.getAttribute('aria-checked')).toBe('false');
    }
});

test('starts with the current display name and saves it on blur', () => {
    const interaction = userEvent.setup();

    render(<AccountSection isLoading={false} />);

    const displayNameInput = screen.getByRole<HTMLInputElement>('textbox', {
        name: 'Display name',
    });

    expect(displayNameInput.value).toBe('Alex');
    expect(screen.getByText('4/64')).toBeTruthy();

    return interaction
        .clear(displayNameInput)
        .then(() => interaction.type(displayNameInput, 'Sam'))
        .then(() => {
            expect(updates).toEqual([]);
            return interaction.tab();
        })
        .then(() =>
            waitFor(() => {
                expect(updates).toEqual([{ displayName: 'Sam' }]);
                expect(selfInCache()?.displayName).toBe('Sam');
            }),
        );
});

test('does not save a whitespace-only display name on blur', () => {
    const interaction = userEvent.setup();

    render(<AccountSection isLoading={false} />);

    const displayNameInput = screen.getByRole('textbox', { name: 'Display name' });

    return interaction
        .clear(displayNameInput)
        .then(() => interaction.type(displayNameInput, '   '))
        .then(() => interaction.tab())
        .then(() => {
            expect(displayNameInput.getAttribute('aria-invalid')).toBe('true');
            expect(screen.getByText('Enter your name.')).toBeTruthy();
            expect(updates).toEqual([]);
        });
});

test('initializes the display name draft when the user fetch completes', () => {
    client.removeQueries({ queryKey: usersKeys.self() });

    const view = render(<AccountSection isLoading />);

    act(() => {
        client.setQueryData(usersKeys.self(), user);
    });

    view.rerender(<AccountSection isLoading={false} />);

    return waitFor(() => {
        const input = screen.getByRole<HTMLInputElement>('textbox');
        expect(input.value).toBe(user.displayName);
    });
});

test('USR-094 the photo itself opens the photo change; name and email are in the same Profile card', async () => {
    const interaction = userEvent.setup();

    render(<AccountSection isLoading={false} />);

    const heading = screen.getByRole('heading', { level: 2, name: 'Profile' });
    const card = heading.closest('section');

    expect(card?.textContent).toContain('user@example.com');
    expect(card?.querySelector('input[type="email"], input[name="email"]')).toBeNull();
    expect(card?.contains(screen.getByRole('textbox', { name: 'Display name' }))).toBe(true);
    expect(card?.contains(screen.getByRole('radiogroup', { name: 'Gender' }))).toBe(true);

    await interaction.click(screen.getByRole('button', { name: 'Change photo' }));
    // #1291 (i470 A2): the photo opens the Profile photo action sheet first.
    expect(screen.getByRole('dialog', { name: 'Profile photo' })).toBeTruthy();
    expect(screen.getByLabelText('Take photo')).toBeTruthy();
    expect(screen.getByLabelText('Choose from library')).toBeTruthy();
});

test('USR-094 nothing is focused when the section opens', () => {
    render(<AccountSection isLoading={false} />);

    expect(document.activeElement).toBe(document.body);
});

test('USR-094 a long name stays whole in the field and gender stays one two-option control (layout itself is not checked in jsdom)', () => {
    const longName = 'Konstantin Vinogradov-Belozersky the Third of Many Names';

    client.setQueryData(usersKeys.self(), { ...user, displayName: longName });
    render(<AccountSection isLoading={false} />);

    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Display name' }).value).toBe(
        longName,
    );
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
});

test('USR-097 #1025 the display name is a TextField: hint below, no error on open, the error after blur', async () => {
    const interaction = userEvent.setup();

    render(<AccountSection isLoading={false} />);

    const displayNameInput = screen.getByRole('textbox', { name: 'Display name' });

    expect(screen.getByText('Group members see this name').id).toBe(
        displayNameInput.getAttribute('aria-describedby'),
    );
    expect(displayNameInput.getAttribute('aria-invalid')).toBeNull();

    await interaction.clear(displayNameInput);
    expect(screen.queryByRole('alert')).toBeNull();

    await interaction.tab();
    expect(screen.getByRole('alert').textContent).toBe('Enter your name.');
    expect(displayNameInput.getAttribute('aria-invalid')).toBe('true');
    expect(updates).toEqual([]);
});
