import { Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'entities/groups';
import type { UpdateGroupParams, UploadGroupCoverParams } from 'entities/groups';
import { GroupWriteRefusedError } from 'hooks/useGroupMutations';
import { testGroup } from 'test/groupFixtures';

import { GroupSettingsForm } from './GroupSettingsForm';

// The group writes, as the test answers them (the hooks' own tests cover the requests).
const updateGroup = vi.fn<(params: UpdateGroupParams) => Promise<Group>>();
const uploadGroupCover = vi.fn<(params: UploadGroupCoverParams) => Promise<Group>>();
const toastError = vi.fn<(message: string) => void>();

vi.mock('hooks/useGroupMutations', async importOriginal => {
    const actual = await importOriginal<typeof import('hooks/useGroupMutations')>();

    return {
        ...actual,
        useUpdateGroup: () => ({ updateGroup, isPending: false }),
        useUploadGroupCover: () => ({ uploadGroupCover, isPending: false }),
    };
});

vi.mock('helpers/toast', () => ({
    toast: { error: (message: string) => toastError(message), success: vi.fn() },
}));

// The confirmations have their own tests: here they only wrap their trigger.
vi.mock('components/modals/leave-group-alert-dialog', () => ({
    LeaveGroupAlertDialog: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('components/modals/remove-group-alert-dialog', () => ({
    RemoveGroupAlertDialog: ({ children }: { children?: ReactNode }) => children,
}));

const group = testGroup('group-1', {
    name: 'Flat 12B',
    description: 'Rent and bills',
    type: 'FLATMATES',
    simplifyDebts: true,
});
const memberGroup: Group = { ...group, role: 'MEMBER' };

const renderForm = (shown: Group = group) =>
    render(<GroupSettingsForm group={shown} />, { wrapper: Theme });

const nameField = () => screen.getByRole('textbox', { name: 'Name' });
const descriptionField = () => screen.getByRole('textbox', { name: 'Description' });
const groupCard = () => screen.getByRole('region', { name: 'Group' });

beforeAll(() => {
    Object.defineProperties(URL, {
        createObjectURL: { configurable: true, value: () => 'blob:cover-preview' },
        revokeObjectURL: { configurable: true, value: () => undefined },
    });
});

beforeEach(() => {
    updateGroup.mockReset();
    uploadGroupCover.mockReset();
    toastError.mockReset();
});

afterEach(() => {
    act(() => {
        onlineManager.setOnline(true);
    });
});

test('GRP-066 the Group card has the name, description, type, cover and Simplify debts; Danger zone comes last', () => {
    renderForm();

    const card = groupCard();
    expect(within(card).getByText('Changes save automatically')).toBeTruthy();
    expect(nameField()).toHaveProperty('value', 'Flat 12B');
    expect(descriptionField()).toHaveProperty('value', 'Rent and bills');
    expect(within(card).getByRole('combobox', { name: 'Type' }).textContent).toContain('Flatmates');
    // The cover picker, named by the field's label (GRP-019: the default cover while none is set).
    expect(within(card).getByLabelText(/^Cover photo/)).toHaveProperty('type', 'file');
    expect(within(card).getByRole('switch', { name: 'Simplify group debts' })).toBeTruthy();

    const regions = screen
        .getAllByRole('region')
        .map(region => region.getAttribute('aria-labelledby'));
    const danger = screen.getByRole('region', { name: 'Danger zone' });
    expect(regions[regions.length - 1]).toBe(danger.getAttribute('aria-labelledby'));
    expect(within(danger).getByRole('button', { name: 'Leave group' })).toBeTruthy();
    expect(within(danger).getByRole('button', { name: 'Delete group' })).toBeTruthy();
    // Members and Add people stay in the supporting pane only; there is no Save button.
    expect(screen.queryByRole('button', { name: 'Add people' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
});

test('GRP-066 no field takes the focus when the tab opens', () => {
    renderForm();

    expect(document.activeElement).toBe(document.body);
});

test('GRP-066 a member sees Leave group but no Delete group', () => {
    renderForm(memberGroup);

    const danger = screen.getByRole('region', { name: 'Danger zone' });
    expect(within(danger).getByRole('button', { name: 'Leave group' })).toBeTruthy();
    expect(within(danger).queryByRole('button', { name: 'Delete group' })).toBeNull();
});

test('GRP-066 the name saves on leaving the field and the card head confirms it', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, name: 'Flat 12C' });
    renderForm();

    await user.clear(nameField());
    await user.type(nameField(), ' Flat 12C ');
    expect(updateGroup).not.toHaveBeenCalled();
    await user.tab();

    expect(updateGroup).toHaveBeenCalledExactlyOnceWith({
        groupId: 'group-1',
        groupName: 'Flat 12C',
    });
    expect(await within(groupCard()).findByText('Saved')).toBeTruthy();
});

test('GRP-066 Enter saves the name; an unchanged name sends nothing', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, name: 'Home' });
    renderForm();

    await user.click(nameField());
    await user.keyboard('{Enter}');
    expect(updateGroup).not.toHaveBeenCalled();

    await user.clear(nameField());
    await user.type(nameField(), 'Home{Enter}');

    expect(updateGroup).toHaveBeenCalledExactlyOnceWith({ groupId: 'group-1', groupName: 'Home' });
});

test('GRP-066 a blank name shows the required error and is not saved', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.clear(nameField());
    await user.tab();

    expect(screen.getByRole('alert').textContent).toContain('Enter a group name.');
    expect(updateGroup).not.toHaveBeenCalled();
});

test('GRP-066 a failed save shows an inline error under its field and keeps the typed text', async () => {
    const user = userEvent.setup();
    updateGroup.mockRejectedValue(new Error('Update failed'));
    renderForm();

    await user.clear(descriptionField());
    await user.type(descriptionField(), 'Groceries');
    await user.tab();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Something went wrong while updating the group.');
    expect(descriptionField().getAttribute('aria-invalid')).toBe('true');
    expect(descriptionField()).toHaveProperty('value', 'Groceries');
    expect(toastError).not.toHaveBeenCalled();
});

test('GRP-066 Enter saves the description; Shift+Enter starts a new line', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue(group);
    renderForm();

    await user.clear(descriptionField());
    await user.type(descriptionField(), 'Rent{Shift>}{Enter}{/Shift}bills');
    expect(updateGroup).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');

    expect(updateGroup).toHaveBeenCalledExactlyOnceWith({
        groupId: 'group-1',
        groupDescription: 'Rent\nbills',
    });
});

test('GRP-066 GRP-025 picking a type saves it at once', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, type: 'TRIP' });
    renderForm();

    await user.click(screen.getByRole('combobox', { name: 'Type' }));
    await user.click(await screen.findByRole('option', { name: 'Trip' }));

    expect(updateGroup).toHaveBeenCalledExactlyOnceWith({ groupId: 'group-1', groupType: 'TRIP' });
});

test('GRP-066 a picked photo uploads at once; a failed upload stays with Try again', async () => {
    const user = userEvent.setup();
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Upload failed'))
        .mockResolvedValueOnce({ ...group, coverUrl: 'https://cdn.example.com/cover.png' });
    renderForm();

    const input = document.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) {
        throw new Error('cover file input not found');
    }
    await user.upload(input, file);

    expect(uploadGroupCover).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: 'group-1', file }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
        'The photo could not be uploaded. Try again.',
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(uploadGroupCover).toHaveBeenCalledTimes(2));
    expect(await within(groupCard()).findByText('Saved')).toBeTruthy();
});

test('GRP-066 a refused save (offline) is a toast, not a field error', async () => {
    const user = userEvent.setup();
    updateGroup.mockRejectedValue(new GroupWriteRefusedError('offline'));
    renderForm();

    await user.clear(nameField());
    await user.type(nameField(), 'Home');
    await user.tab();

    await waitFor(() => expect(toastError).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
});

test('GRP-066 NET-006 offline the fields are disabled and the card head says why', () => {
    act(() => {
        onlineManager.setOnline(false);
    });
    renderForm();

    expect(
        within(groupCard())
            .getAllByRole('status')
            .map(status => status.textContent),
    ).toContain('An internet connection is required');
    expect(nameField()).toHaveProperty('disabled', true);
    expect(descriptionField()).toHaveProperty('disabled', true);
});
