import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { groupsListQueryOptions } from 'entities/groups';
import { usersKeys } from 'entities/users';
import { IMAGE_FILE_ACCEPT } from 'helpers/imageFile';
import { NEW_GROUP_NAV_STATE } from 'helpers/newGroupInvite';
import { toast } from 'helpers/toast';
import { GROUPS_FRESH_READ_KEY } from 'hooks/useGroupsList';
import { useAuthStore } from 'store/authStore';
import { toTestGroup } from 'test/groupFixtures';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { CreateUpdateGroupModal } from './CreateUpdateGroupModal';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { progress?: number; type?: string; names?: string }) => {
            if (options?.progress !== undefined) {
                return `${key}:${options.progress}`;
            }
            if (options?.names !== undefined) {
                return `${key}:${options.names}`;
            }
            return options?.type === undefined ? key : `${key}:${options.type}`;
        },
    }),
}));

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));

vi.mock('i18next', () => ({
    default: { t: (key: string) => key, exists: () => false },
}));

const group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: 'Trip expenses',
    creator: {
        id: 'user-1',
        email: 'alice@example.com',
        displayName: 'Alice',
        firstName: 'Alice',
        lastName: null,
        picture: null,
        createdAt: 1,
        updatedAt: 1,
    },
    members: [],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/original.webp',
    type: 'TRIP',
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

const server = setupMswServer();

// The friends `GET /users/known-users` answers (GRP-007); none unless a test sets them.
let knownFriends: unknown[] = [];

const wireFriend = (id: string, firstName: string) => ({
    user: {
        id,
        email: `${id}@example.com`,
        displayName: `${firstName} Example`,
        firstName,
        lastName: 'Example',
        picture: null,
        createdAt: 1,
        updatedAt: 1,
    },
    balances: [],
    lastUsedCurrency: null,
    lastSelectedCurrency: null,
});

const memberOf = (id: string, firstName: string) => ({
    user: wireFriend(id, firstName).user,
    balancesByCurrency: {},
});

// The server's group writes, as the test answers them (a rejection fails the request).
const createGroup = vi.fn<(body: unknown) => Promise<Group>>();
const updateGroup = vi.fn<(groupId: string, body: unknown) => Promise<Group>>();
const uploadGroupCover = vi.fn<(groupId: string) => Promise<Group>>();

const answer = (write: () => Promise<Group>): Promise<Response> =>
    write().then(
        body => HttpResponse.json(body),
        () => HttpResponse.json({ code: 'SYSTEM.INTERNAL' }, { status: 500 }),
    );
interface ToastAction {
    label: unknown;
    onClick: () => void;
}

const isToastAction = (value: unknown): value is ToastAction =>
    typeof value === 'object' &&
    value !== null &&
    'label' in value &&
    'onClick' in value &&
    typeof value.onClick === 'function';

const OPEN_MODAL_LABEL = 'Open group modal';
// The PhotoField file input is named by its label and "Add photo" (the mocked t returns keys).
const COVER_INPUT_NAME = 'modal.cover.label field.photo.add';

/** The cover file input: the whole empty box, or the hidden one behind Change. */
const coverInput = (): HTMLInputElement => {
    const input = document.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) {
        throw new Error('cover file input not found');
    }
    return input;
};

const LocationProbe = () => {
    const location = useLocation();

    return (
        <output data-testid="location" data-state={JSON.stringify(location.state)}>
            {location.pathname}
        </output>
    );
};

/** #1180: the cover is an optional row; it opens today's cover picker in place. */
const openCoverRow = (interaction: ReturnType<typeof userEvent.setup>): Promise<void> =>
    interaction.click(screen.getByRole('button', { name: /^modal\.cover\.add/ }));

const renderModal = (type: 'create' | 'update', editedGroup: Group = group) => {
    const trigger = <button type="button">{OPEN_MODAL_LABEL}</button>;

    return render(
        <MemoryRouter initialEntries={['/dashboard']}>
            {type === 'create' ? (
                <CreateUpdateGroupModal type="create">{trigger}</CreateUpdateGroupModal>
            ) : (
                <CreateUpdateGroupModal type="update" group={toTestGroup(editedGroup)}>
                    {trigger}
                </CreateUpdateGroupModal>
            )}
            <LocationProbe />
        </MemoryRouter>,
    );
};

beforeEach(() => {
    vi.clearAllMocks();
    createGroup.mockReset();
    updateGroup.mockReset();
    uploadGroupCover.mockReset();
    knownFriends = [];
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient();
    server.use(
        http.post('*/groups', ({ request }) =>
            answer(() => request.json().then(body => createGroup(body))),
        ),
        http.patch('*/groups/:groupId', ({ params, request }) =>
            answer(() => request.json().then(body => updateGroup(String(params.groupId), body))),
        ),
        http.put('*/groups/:groupId/cover', ({ params }) =>
            answer(() => uploadGroupCover(String(params.groupId))),
        ),
        http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get('*/users/known-users', () => HttpResponse.json({ friends: knownFriends })),
    );

    Object.defineProperties(URL, {
        createObjectURL: {
            configurable: true,
            value: vi.fn(() => 'blob:group-cover-preview'),
        },
        revokeObjectURL: {
            configurable: true,
            value: vi.fn(),
        },
    });
});

afterEach(() => {
    onlineManager.setOnline(true);
    useAuthStore.setState({ status: 'unknown' });
});

test('#1010 opens New group titled, with the close control and one primary, no Cancel', () => {
    const user = userEvent.setup();
    renderModal('create');

    return user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL })).then(() => {
        expect(screen.getByRole('dialog', { name: 'modal.titleCreate' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'buttons.close' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'common:buttons.createGroup' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'common:buttons.cancel' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'buttons.cancel' })).toBeNull();
    });
});

test('#1009 #1067 New group starts with the empty PhotoField below the name (board 2 b), no preview', () => {
    const interaction = userEvent.setup();

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => openCoverRow(interaction))
        .then(() => {
            const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });
            const coverPicker = screen.getByLabelText(COVER_INPUT_NAME);

            expect(screen.queryByRole('img', { name: 'modal.cover.previewLabel' })).toBeNull();
            expect(screen.getByText('modal.cover.label')).toBeTruthy();
            expect(coverPicker.getAttribute('accept')).toBe(IMAGE_FILE_ACCEPT);
            // The cover field is its own field below the name (board 2 b), not inside the name field.
            expect(
                coverPicker.compareDocumentPosition(nameInput) & Node.DOCUMENT_POSITION_PRECEDING,
            ).not.toBe(0);
            expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();
        });
});

test('#966 GRP-002 shows the required group name message below the field after it is cleared', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

    await interaction.click(nameInput);
    await interaction.keyboard('x{Backspace}');
    expect(screen.queryByText('modal.fields.nameRequired')).toBeNull();
    await interaction.tab();

    const alert = screen.getByRole('alert');
    const message = screen.getByText('modal.fields.nameRequired');
    expect(alert.textContent).toBe('modal.fields.nameRequired');
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    // #1180: the helper "Everyone in the group sees this" stays described next to the error.
    expect(nameInput.getAttribute('aria-describedby')?.split(' ')).toContain(message.id);
    const messageId = message.id;
    expect(message.compareDocumentPosition(nameInput)).toBe(Node.DOCUMENT_POSITION_PRECEDING);

    await interaction.type(nameInput, 'Trip');
    expect(screen.queryByText('modal.fields.nameRequired')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(nameInput.getAttribute('aria-invalid')).toBeNull();
    expect(nameInput.getAttribute('aria-describedby')?.split(' ') ?? []).not.toContain(messageId);
});

test('reveals an optional description in create mode', () => {
    const interaction = userEvent.setup();

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => {
            expect(screen.queryByPlaceholderText('modal.fields.descriptionPlaceholder')).toBeNull();
            const descriptionButton = screen.getByRole('button', {
                name: 'modal.fields.addDescription',
            });

            expect(descriptionButton.dataset.variant).toBe('secondary');
            expect(
                descriptionButton.querySelector('[data-expanded]')?.getAttribute('data-expanded'),
            ).toBe('false');

            return interaction.click(descriptionButton);
        })
        .then(() => {
            expect(
                screen
                    .getByRole('button', { name: 'modal.fields.addDescription' })
                    .querySelector('[data-expanded]')
                    ?.getAttribute('data-expanded'),
            ).toBe('true');
            const descriptionInput = screen.getByRole('textbox', {
                name: 'common:fields.description',
            });

            expect(descriptionInput.getAttribute('maxlength')).toBe('160');
            expect(screen.getByText('0/160')).toBeTruthy();
        });
});

test('GRP-002: the group name input allows 100 characters', () => {
    const interaction = userEvent.setup();

    renderModal('create');

    return interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL })).then(() => {
        const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

        expect(nameInput.getAttribute('maxlength')).toBe('100');
        expect(screen.getByText('0/100')).toBeTruthy();
    });
});

test('GRP-002: creates a group with a 100-character name', () => {
    const interaction = userEvent.setup();
    const longName = 'a'.repeat(100);

    createGroup.mockResolvedValue({ ...group, name: longName });
    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => interaction.click(screen.getByPlaceholderText('modal.fields.namePlaceholder')))
        .then(() => interaction.paste(longName))
        .then(() => {
            expect(screen.getByPlaceholderText('modal.fields.namePlaceholder')).toHaveProperty(
                'value',
                longName,
            );
            return interaction.click(
                screen.getByRole('button', { name: 'common:buttons.createGroup' }),
            );
        })
        .then(() =>
            waitFor(() => {
                expect(createGroup).toHaveBeenCalledWith({ name: longName, type: 'OTHER' });
            }),
        );
});

test('GRP-002: caps a 101-character group name at 100 characters', () => {
    const interaction = userEvent.setup();

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => interaction.click(screen.getByPlaceholderText('modal.fields.namePlaceholder')))
        .then(() => interaction.paste('b'.repeat(101)))
        .then(() => {
            expect(screen.getByPlaceholderText('modal.fields.namePlaceholder')).toHaveProperty(
                'value',
                'b'.repeat(100),
            );
            expect(screen.getByText('100/100')).toBeTruthy();
        });
});

test('GRP-002: update accepts a name up to 100 characters and caps it there', () => {
    const interaction = userEvent.setup();
    const existingName = 'c'.repeat(99);
    const groupWithLongName = { ...group, name: existingName } satisfies Group;
    const nameInput = () => screen.getByPlaceholderText('modal.fields.namePlaceholder');

    updateGroup.mockResolvedValue({ ...groupWithLongName, name: `${existingName}d` });
    renderModal('update', groupWithLongName);

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => {
            expect(nameInput()).toHaveProperty('value', existingName);
            // #1025: no error and no aria-invalid on open.
            expect(nameInput().getAttribute('aria-invalid')).toBeNull();
            expect(screen.getByText('99/100')).toBeTruthy();
            return interaction.type(nameInput(), 'd');
        })
        .then(() => {
            expect(nameInput()).toHaveProperty('value', `${existingName}d`);
            expect(screen.getByText('100/100')).toBeTruthy();
            return interaction.paste('efg');
        })
        .then(() => {
            expect(nameInput()).toHaveProperty('value', `${existingName}d`);
            expect(screen.getByText('100/100')).toBeTruthy();
            return interaction.click(
                screen.getByRole('button', { name: 'common:buttons.saveGroup' }),
            );
        })
        .then(() =>
            waitFor(() => {
                expect(updateGroup).toHaveBeenCalledWith(group.id, {
                    name: `${existingName}d`,
                    description: group.description,
                });
            }),
        );
});

test('preserves the description draft while its field is collapsed', () => {
    const interaction = userEvent.setup();

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'modal.fields.addDescription' })),
        )
        .then(() =>
            interaction.type(
                screen.getByPlaceholderText('modal.fields.descriptionPlaceholder'),
                'Shared trip',
            ),
        )
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'modal.fields.addDescription' })),
        )
        .then(() => {
            expect(screen.queryByPlaceholderText('modal.fields.descriptionPlaceholder')).toBeNull();
            return interaction.click(
                screen.getByRole('button', { name: 'modal.fields.addDescription' }),
            );
        })
        .then(() => {
            expect(
                screen.getByPlaceholderText('modal.fields.descriptionPlaceholder'),
            ).toHaveProperty('value', 'Shared trip');
        });
});

test('shows the description textarea immediately in update mode when it is empty', () => {
    const interaction = userEvent.setup();
    const groupWithoutDescription = { ...group, description: null } satisfies Group;

    renderModal('update', groupWithoutDescription);

    return interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL })).then(() => {
        expect(screen.queryByRole('button', { name: 'modal.fields.addDescription' })).toBeNull();
        expect(screen.getByRole('textbox', { name: 'common:fields.description' })).toHaveProperty(
            'value',
            '',
        );
    });
});

test('#1009 Edit group without a cover opens with the empty, enabled PhotoField', () => {
    const interaction = userEvent.setup();
    const groupWithoutCover = { ...group, coverUrl: null } satisfies Group;

    renderModal('update', groupWithoutCover);

    return interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL })).then(() => {
        const picker = screen.getByLabelText(COVER_INPUT_NAME);

        expect(picker).toHaveProperty('disabled', false);
        expect(screen.queryByRole('img', { name: 'modal.cover.previewLabel' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'field.photo.change' })).toBeNull();
    });
});

test('#1009 Edit group with a cover shows the preview with Change; Remove only for a new pick', async () => {
    const interaction = userEvent.setup();
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });

    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
    expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
        'src',
        group.coverUrl,
    );
    expect(screen.getByRole('button', { name: 'field.photo.change' })).toBeTruthy();
    // There is no API to delete a saved cover: Remove shows only for a picked file.
    expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();

    await interaction.upload(coverInput(), file);
    fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
    expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
        'src',
        'blob:group-cover-preview',
    );

    await interaction.click(screen.getByRole('button', { name: 'field.photo.remove' }));
    fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
    expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
        'src',
        group.coverUrl,
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:group-cover-preview');
    expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();
});

test('#1009 Remove drops the picked cover of a New group back to the empty field', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(interaction);
    await interaction.upload(
        coverInput(),
        new File(['cover'], 'cover.webp', { type: 'image/webp' }),
    );

    expect(screen.getByRole('button', { name: 'field.photo.change' })).toBeTruthy();
    await interaction.click(screen.getByRole('button', { name: 'field.photo.remove' }));

    expect(screen.queryByRole('img', { name: 'modal.cover.previewLabel' })).toBeNull();
    expect(screen.getByLabelText(COVER_INPUT_NAME)).toBeTruthy();
});

test('creates a group before uploading the selected cover and closes after both succeed', () => {
    const interaction = userEvent.setup();
    const file = new File(['cover'], 'cover.webp', { type: 'image/webp' });
    let resolveCreate: ((createdGroup: Group) => void) | undefined;
    let resolveUpload: ((updatedGroup: Group) => void) | undefined;
    const createPromise = new Promise<Group>(resolve => {
        resolveCreate = resolve;
    });
    const uploadPromise = new Promise<Group>(resolve => {
        resolveUpload = resolve;
    });

    createGroup.mockReturnValue(createPromise);
    uploadGroupCover.mockReturnValue(uploadPromise);

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => openCoverRow(interaction))
        .then(() => {
            expect(screen.getByLabelText(COVER_INPUT_NAME).getAttribute('accept')).toBe(
                IMAGE_FILE_ACCEPT,
            );
            return interaction.type(
                screen.getByPlaceholderText('modal.fields.namePlaceholder'),
                'New Trip',
            );
        })
        .then(() => interaction.upload(coverInput(), file))
        .then(() => {
            fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
            expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
                'src',
                'blob:group-cover-preview',
            );
            return interaction.click(
                screen.getByRole('button', { name: 'common:buttons.createGroup' }),
            );
        })
        .then(() =>
            waitFor(() => {
                expect(createGroup).toHaveBeenCalledWith({ name: 'New Trip', type: 'OTHER' });
            }),
        )
        .then(() => {
            expect(uploadGroupCover).not.toHaveBeenCalled();

            if (!resolveCreate) {
                throw new Error('Create resolver was not initialized');
            }

            resolveCreate({ ...group, name: 'New Trip' });

            return waitFor(() => {
                expect(uploadGroupCover).toHaveBeenCalledWith(group.id);
                expect(screen.getByTestId('location').textContent).toBe('/dashboard');
                expect(screen.getByRole('dialog')).toBeTruthy();
                // #1009 uploading: the PhotoField shows the percent and hides Change and Remove.
                expect(screen.getByText(/^field\.photo\.progress:\d+$/)).toBeTruthy();
                expect(screen.queryByRole('button', { name: 'field.photo.change' })).toBeNull();
                expect(screen.getByRole('button', { name: 'buttons.close' })).toHaveProperty(
                    'disabled',
                    true,
                );
                // #1010: the close control is the only exit; there is no Cancel to disable.
                expect(screen.queryByRole('button', { name: 'common:buttons.cancel' })).toBeNull();
                expect(screen.getByPlaceholderText('modal.fields.namePlaceholder')).toHaveProperty(
                    'disabled',
                    true,
                );
            });
        })
        .then(() => {
            if (!resolveUpload) {
                throw new Error('Upload resolver was not initialized');
            }

            resolveUpload({ ...group, name: 'New Trip', coverUrl: 'https://cdn/new.webp' });

            return waitFor(() => {
                expect(screen.queryByRole('dialog')).toBeNull();
                expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:group-cover-preview');
            });
        });
});

test('navigates to a created group when no cover is selected', () => {
    const interaction = userEvent.setup();
    const createdGroup = { ...group, name: 'New Trip' } satisfies Group;

    createGroup.mockResolvedValue(createdGroup);
    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() =>
            interaction.type(
                screen.getByPlaceholderText('modal.fields.namePlaceholder'),
                createdGroup.name,
            ),
        )
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' })),
        )
        .then(() =>
            waitFor(() => {
                expect(uploadGroupCover).not.toHaveBeenCalled();
                expect(screen.queryByRole('dialog')).toBeNull();
                expect(screen.getByTestId('location').textContent).toBe(
                    `/group/${createdGroup.id}`,
                );
            }),
        );
});

test('rejects an unsupported cover before updating a group', () => {
    const interaction = userEvent.setup({ applyAccept: false });
    const file = new File(['cover'], 'cover.gif', { type: 'image/gif' });

    renderModal('update');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => {
            fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
            expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
                'src',
                group.coverUrl,
            );
            return interaction.upload(coverInput(), file);
        })
        .then(() => {
            expect(screen.getByRole('alert').textContent).toBe(
                'field.photo.errors.unsupportedType',
            );
            expect(updateGroup).not.toHaveBeenCalled();
            expect(uploadGroupCover).not.toHaveBeenCalled();
        });
});

test('updates group fields without uploading when no new cover is selected', () => {
    const interaction = userEvent.setup();
    const updatedGroup = { ...group, name: 'Renamed Trip' } satisfies Group;

    updateGroup.mockResolvedValue(updatedGroup);
    renderModal('update');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => interaction.clear(screen.getByPlaceholderText('modal.fields.namePlaceholder')))
        .then(() =>
            interaction.type(
                screen.getByPlaceholderText('modal.fields.namePlaceholder'),
                updatedGroup.name,
            ),
        )
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' })),
        )
        .then(() =>
            waitFor(() => {
                expect(updateGroup).toHaveBeenCalledOnce();
                expect(uploadGroupCover).not.toHaveBeenCalled();
                expect(screen.queryByRole('dialog')).toBeNull();
                expect(screen.getByTestId('location').textContent).toBe('/dashboard');
            }),
        );
});

test('clears an existing group description', () => {
    const interaction = userEvent.setup();
    const updatedGroup = { ...group, description: null } satisfies Group;

    updateGroup.mockResolvedValue(updatedGroup);
    renderModal('update');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() =>
            interaction.clear(screen.getByRole('textbox', { name: 'common:fields.description' })),
        )
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' })),
        )
        .then(() =>
            waitFor(() => {
                expect(updateGroup).toHaveBeenCalledWith(group.id, {
                    name: group.name,
                    description: '',
                });
            }),
        );
});

test('updates group fields before uploading a newly selected cover', () => {
    const interaction = userEvent.setup();
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });
    const updatedGroup = { ...group, name: 'Renamed Trip' } satisfies Group;
    const groupWithCover = {
        ...updatedGroup,
        coverUrl: 'https://cdn.example.com/new.png',
    } satisfies Group;

    updateGroup.mockResolvedValue(updatedGroup);
    uploadGroupCover.mockResolvedValue(groupWithCover);
    renderModal('update');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => interaction.upload(coverInput(), file))
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' })),
        )
        .then(() =>
            waitFor(() => {
                expect(updateGroup).toHaveBeenCalledOnce();
                expect(uploadGroupCover).toHaveBeenCalledWith(updatedGroup.id);
                expect(screen.queryByRole('dialog')).toBeNull();
            }),
        );
});

// What the group forms log with `console.error(message, error)` when a write or an upload fails.
const CREATE_ERROR_LOG = 'Error creating group:';
const COVER_UPLOAD_ERROR_LOG = 'Error uploading group cover:';
const UPDATE_ERROR_LOG = 'Error updating group:';

/**
 * Silences only the expected failure log `message`, so a failure-path test can assert it; any
 * other `console.error` still prints.
 */
const spyExpectedErrorLog = (message: string) => {
    const print = console.error.bind(console);

    return vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
        if (args[0] !== message) {
            print(...args);
        }
    });
};

/** Waits until `message` was logged `times` times, each with the error. */
const expectErrorLogged = (
    errorLog: ReturnType<typeof spyExpectedErrorLog>,
    message: string,
    times = 1,
) =>
    waitFor(() => {
        const calls = errorLog.mock.calls.filter(([first]) => first === message);

        expect(calls).toHaveLength(times);
        for (const [, error] of calls) {
            expect(error).toBeInstanceOf(Error);
        }
    });

test('locks created group details while retrying a failed cover upload', () => {
    const interaction = userEvent.setup();
    const file = new File(['cover'], 'cover.webp', { type: 'image/webp' });
    const createdGroup = { ...group, name: 'New Trip' } satisfies Group;
    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);

    createGroup.mockResolvedValue(createdGroup);
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...createdGroup, coverUrl: 'https://cdn/new.webp' });

    renderModal('create');

    return interaction
        .click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }))
        .then(() => openCoverRow(interaction))
        .then(() =>
            interaction.type(
                screen.getByPlaceholderText('modal.fields.namePlaceholder'),
                createdGroup.name,
            ),
        )
        .then(() => interaction.upload(coverInput(), file))
        .then(() =>
            interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' })),
        )
        .then(() =>
            waitFor(() => {
                expect(screen.getByRole('dialog')).toBeTruthy();
                expect(createGroup).toHaveBeenCalledOnce();
                expect(uploadGroupCover).toHaveBeenCalledOnce();
                expect(screen.getByTestId('location').textContent).toBe('/dashboard');
                expect(screen.getByPlaceholderText('modal.fields.namePlaceholder')).toHaveProperty(
                    'disabled',
                    true,
                );
                expect(screen.getByRole('button', { name: 'modal.cover.retry' })).toBeTruthy();
                // The upload failure stays in the cover field; the group exists, so no Remove.
                expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
                expect(toast.error).not.toHaveBeenCalled();
                expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();
            }),
        )
        .then(() => expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG))
        .then(() => interaction.click(screen.getByRole('button', { name: 'modal.cover.retry' })))
        .then(() =>
            waitFor(() => {
                expect(createGroup).toHaveBeenCalledOnce();
                expect(uploadGroupCover).toHaveBeenCalledTimes(2);
                expect(screen.queryByRole('dialog')).toBeNull();
            }),
        );
});

test('#1009 valid pick, then invalid pick: the error shows and Save does not upload the first pick', async () => {
    const interaction = userEvent.setup({ applyAccept: false });
    const createdGroup = { ...group, name: 'New Trip' } satisfies Group;

    createGroup.mockResolvedValue(createdGroup);
    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(interaction);
    await interaction.type(
        screen.getByPlaceholderText('modal.fields.namePlaceholder'),
        createdGroup.name,
    );
    await interaction.upload(
        coverInput(),
        new File(['cover'], 'cover.webp', { type: 'image/webp' }),
    );
    expect(screen.getByAltText('modal.cover.previewLabel')).toBeTruthy();

    await interaction.upload(coverInput(), new File(['cover'], 'cover.gif', { type: 'image/gif' }));

    expect(screen.getByRole('alert').textContent).toBe('field.photo.errors.unsupportedType');
    // The first pick is dropped: the empty field again, nothing to upload.
    expect(screen.queryByAltText('modal.cover.previewLabel')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:group-cover-preview');

    await interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
    await waitFor(() => {
        expect(createGroup).toHaveBeenCalledOnce();
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(uploadGroupCover).not.toHaveBeenCalled();
});

test('#1009 a failed cover upload on Edit shows in the field; Try again re-runs the upload', async () => {
    const interaction = userEvent.setup();

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    updateGroup.mockResolvedValue(group);
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...group, coverUrl: 'https://cdn/new.webp' });
    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));

    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
    });
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();

    await interaction.click(screen.getByRole('button', { name: 'field.photo.retry' }));
    await waitFor(() => {
        expect(uploadGroupCover).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    // The details were saved by the first press: Try again re-runs only the upload.
    expect(updateGroup).toHaveBeenCalledOnce();
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

test('#1009 Edit: Try again after the details changed only re-uploads; the primary saves the details', async () => {
    const interaction = userEvent.setup();

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    updateGroup.mockImplementation((_groupId, body) =>
        Promise.resolve({ ...group, ...(body as Partial<Group>) }),
    );
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...group, coverUrl: 'https://cdn/new.webp' });
    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
    });
    expect(updateGroup).toHaveBeenCalledOnce();

    await interaction.type(screen.getByPlaceholderText('modal.fields.namePlaceholder'), '!');
    await interaction.click(screen.getByRole('button', { name: 'field.photo.retry' }));
    await waitFor(() => {
        expect(uploadGroupCover).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
    });
    // The upload went to the saved group; the edited name is not saved by Try again.
    expect(uploadGroupCover).toHaveBeenLastCalledWith(group.id);
    expect(updateGroup).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog')).toBeTruthy();
    // The uploaded file is now the saved cover: no Remove (the API cannot delete it).
    expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();

    await interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(updateGroup).toHaveBeenCalledTimes(2);
    expect(updateGroup).toHaveBeenLastCalledWith(group.id, {
        name: `${group.name}!`,
        description: group.description,
    });
    // The cover the Try again uploaded is not uploaded again.
    expect(uploadGroupCover).toHaveBeenCalledTimes(2);
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

test('#1009 Edit: Try again with a blank name still re-uploads the cover to the saved group', async () => {
    const interaction = userEvent.setup();

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    updateGroup.mockResolvedValue(group);
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...group, coverUrl: 'https://cdn/new.webp' });
    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
    });

    await interaction.clear(screen.getByPlaceholderText('modal.fields.namePlaceholder'));
    await interaction.click(screen.getByRole('button', { name: 'field.photo.retry' }));
    await waitFor(() => {
        expect(uploadGroupCover).toHaveBeenCalledTimes(2);
    });
    expect(updateGroup).toHaveBeenCalledOnce();
    // The blank name is not saved: the modal stays open with the primary disabled.
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(
        screen.getByRole('button', { name: 'common:buttons.saveGroup' }).hasAttribute('disabled'),
    ).toBe(true);
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

test('#1009 Create: Try again in the cover field uploads again without creating the group twice', async () => {
    const interaction = userEvent.setup();
    const createdGroup = { ...group, name: 'New Trip' } satisfies Group;

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    createGroup.mockResolvedValue(createdGroup);
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...createdGroup, coverUrl: 'https://cdn/new.webp' });
    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(interaction);
    await interaction.type(
        screen.getByPlaceholderText('modal.fields.namePlaceholder'),
        createdGroup.name,
    );
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
    });

    await interaction.click(screen.getByRole('button', { name: 'field.photo.retry' }));
    await waitFor(() => {
        expect(uploadGroupCover).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(createGroup).toHaveBeenCalledOnce();
    expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

test('#1009 Create: with the group created and no cover file left, the primary only finishes', async () => {
    const interaction = userEvent.setup({ applyAccept: false });
    const createdGroup = { ...group, name: 'New Trip' } satisfies Group;

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    createGroup.mockResolvedValue(createdGroup);
    uploadGroupCover.mockRejectedValueOnce(new Error('Cover upload failed'));
    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(interaction);
    await interaction.type(
        screen.getByPlaceholderText('modal.fields.namePlaceholder'),
        createdGroup.name,
    );
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
    await waitFor(() => {
        expect(screen.getByRole('button', { name: 'modal.cover.retry' })).toBeTruthy();
    });

    // A rejected pick drops the file: nothing is left to retry.
    await interaction.upload(coverInput(), new File(['cover'], 'cover.gif', { type: 'image/gif' }));
    expect(screen.queryByRole('button', { name: 'modal.cover.retry' })).toBeNull();

    await interaction.click(screen.getByRole('button', { name: 'common:buttons.close' }));
    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(createGroup).toHaveBeenCalledOnce();
    expect(uploadGroupCover).toHaveBeenCalledOnce();
    expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

// An update refused before it is sent (offline, or signed out meanwhile): saved in the modal.
const saveRefusedUpdate = async (): Promise<void> => {
    const interaction = userEvent.setup();

    const errorLog = spyExpectedErrorLog(UPDATE_ERROR_LOG);
    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    // The refusal settles: the error is logged after its toast.
    await expectErrorLogged(errorLog, UPDATE_ERROR_LOG);
};

test('NET-006: flag off, offline: the cover picker is disabled with the hint; back online: enabled', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(interaction);
    act(() => {
        onlineManager.setOnline(false);
    });
    const picker = () => screen.getByLabelText(COVER_INPUT_NAME);
    const description = (element: Element) =>
        (element.getAttribute('aria-describedby') ?? '')
            .split(' ')
            .map(id => document.getElementById(id)?.textContent)
            .join(' ');

    // #1035: blocked, the cover action stays in the Tab order, named, aria-disabled and described
    // by the visible note that says why (as `<OnlineOnly>` keeps a blocked action focusable).
    expect(picker()).toHaveProperty('disabled', false);
    expect(picker().getAttribute('aria-disabled')).toBe('true');
    expect(picker().closest('[data-online-only="group.cover"]')).not.toBeNull();
    expect(screen.getByText('common:outbox.onlineRequired')).toBeTruthy();
    expect(description(picker())).toContain('common:outbox.onlineRequired');
    picker().focus();
    expect(document.activeElement).toBe(picker());
    // Activating it opens no file dialog, and a file dropped on it is ignored.
    expect(fireEvent.click(picker())).toBe(false);
    await interaction.upload(picker(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    expect(screen.queryByAltText('modal.cover.previewLabel')).toBeNull();

    act(() => {
        onlineManager.setOnline(true);
    });
    expect(picker()).toHaveProperty('disabled', false);
    expect(picker().hasAttribute('aria-disabled')).toBe(false);
    expect(description(picker())).not.toContain('common:outbox.onlineRequired');
    expect(picker().closest('[data-online-only]')).toBeNull();
    expect(screen.queryByText('common:outbox.onlineRequired')).toBeNull();
});

test('NET-006 #1035: offline, Change and Remove of a picked cover stay focusable and say why', async () => {
    const interaction = userEvent.setup();

    renderModal('update');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    act(() => {
        onlineManager.setOnline(false);
    });
    const note = screen.getByText('common:outbox.onlineRequired');

    for (const name of ['field.photo.change', 'field.photo.remove']) {
        const button = screen.getByRole('button', { name });

        expect(button).toHaveProperty('disabled', false);
        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(button.getAttribute('aria-describedby')).toBe(note.id);
        button.focus();
        expect(document.activeElement).toBe(button);
    }
    // Remove does nothing while blocked: the picked cover stays.
    await interaction.click(screen.getByRole('button', { name: 'field.photo.remove' }));
    expect(screen.getByAltText('modal.cover.previewLabel')).toHaveProperty(
        'src',
        'blob:group-cover-preview',
    );
});

test('an update refused offline keeps the modal open and says the network is offline', async () => {
    onlineManager.setOnline(false);

    await saveRefusedUpdate();

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('errors:network.offline');
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'common:buttons.saveGroup' })).toHaveProperty(
        'disabled',
        false,
    );
    expect(updateGroup).not.toHaveBeenCalled();
});

test('an update refused after a sign-out keeps the modal open and shows no toast', async () => {
    useAuthStore.setState({ status: 'unauthenticated', unauthReason: 'signed_out' });

    await saveRefusedUpdate();

    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(updateGroup).not.toHaveBeenCalled();
});

test('#1010 a clean New group closes at once from the close control', async () => {
    const user = userEvent.setup();
    renderModal('create');

    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('#1010 a typed New group asks to discard; Cancel keeps the input, Discard closes', async () => {
    const user = userEvent.setup();
    renderModal('create');

    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Lisbon');
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(screen.getByRole('alertdialog', { name: 'overlays.discardTitle' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'buttons.cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'common:fields.groupName' })).toHaveProperty(
        'value',
        'Lisbon',
    );

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'buttons.discard' }));

    expect(screen.queryByRole('dialog')).toBeNull();
});

test('#1010 Edit group asks to discard only once a field differs from the opened group', async () => {
    const user = userEvent.setup();
    renderModal('update');

    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    const name = screen.getByRole('textbox', { name: 'common:fields.groupName' });
    await user.type(name, '!');
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(screen.getByRole('alertdialog', { name: 'overlays.discardTitle' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'buttons.cancel' }));
    expect(name).toHaveProperty('value', 'Weekend Trip!');

    await user.type(name, '{Backspace}');
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('DSH-021 controlled: Edit group opens from isOpened; the close control calls onOpenChange(false)', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const renderControlled = (isOpened: boolean) => (
        <MemoryRouter>
            <CreateUpdateGroupModal
                type="update"
                group={toTestGroup(group)}
                isOpened={isOpened}
                onOpenChange={onOpenChange}
            />
        </MemoryRouter>
    );
    const { rerender } = render(renderControlled(true));

    expect(screen.getByRole('dialog', { name: 'modal.titleEdit' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(renderControlled(false));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('AUTH-080 defaultOpen opens New group without a trigger; the close control closes it', async () => {
    const interaction = userEvent.setup();

    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <CreateUpdateGroupModal type="create" defaultOpen />
        </MemoryRouter>,
    );

    expect(screen.getByRole('dialog', { name: 'modal.titleCreate' })).toBeTruthy();

    await interaction.click(screen.getByRole('button', { name: 'buttons.close' }));

    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

// GRP-019: the default cover in the cover field (DefaultGroupCover), its type in `data-cover-type`.
const defaultCoverType = (): string | undefined =>
    document.querySelector<HTMLElement>('[data-cover-type]')?.dataset.coverType;
const TYPE_LABEL = 'modal.type.label';
const EDIT_TYPE_LABEL = 'modal.type.editLabel';
const TYPE_NAMES = [
    'types.trip',
    'types.flatmates',
    'types.couple',
    'types.event',
    'types.teams',
    'types.other',
];

test('GRP-006 New group shows the six type chips above the name, none picked', async () => {
    const user = userEvent.setup();
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    await openCoverRow(user);

    const types = screen.getByRole('radiogroup', { name: TYPE_LABEL });
    const chips = screen.getAllByRole('radio');
    const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

    expect(chips.map(chip => chip.textContent)).toEqual(TYPE_NAMES);
    expect(chips.every(chip => chip.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(types.compareDocumentPosition(nameInput) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // No pick: the generic name hint and today's empty "Add photo" box, no default cover.
    expect(nameInput.getAttribute('placeholder')).toBe('modal.fields.namePlaceholder');
    expect(defaultCoverType()).toBeUndefined();
    expect(screen.queryByText(/modal\.cover\.defaultCaption/)).toBeNull();
    expect(screen.getByLabelText(COVER_INPUT_NAME)).toBe(coverInput());
});

test('GRP-006 a group created without a type pick is sent as OTHER', async () => {
    const user = userEvent.setup();
    createGroup.mockResolvedValue({ ...group, type: 'OTHER' });
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Flat');
    await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

    await waitFor(() => {
        expect(createGroup).toHaveBeenCalledWith({ name: 'Flat', type: 'OTHER' });
    });
});

test('GRP-006 picking a type sets the name hint and its default cover; the typed name is kept', async () => {
    const user = userEvent.setup();
    createGroup.mockResolvedValue({ ...group, type: 'COUPLE' });
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(user);
    const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    expect(nameInput.getAttribute('placeholder')).toBe('modal.type.hints.trip');
    expect(defaultCoverType()).toBe('TRIP');

    await user.type(nameInput, 'Us');
    await user.click(screen.getByRole('radio', { name: 'types.couple' }));

    expect(nameInput).toHaveProperty('value', 'Us');
    expect(nameInput.getAttribute('placeholder')).toBe('modal.type.hints.couple');
    expect(defaultCoverType()).toBe('COUPLE');
    expect(screen.getByRole('radio', { name: 'types.couple' }).getAttribute('aria-checked')).toBe(
        'true',
    );
    expect(screen.getByRole('radio', { name: 'types.trip' }).getAttribute('aria-checked')).toBe(
        'false',
    );

    await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
    await waitFor(() => {
        expect(createGroup).toHaveBeenCalledWith({ name: 'Us', type: 'COUPLE' });
    });
});

test('GRP-006 a type pick alone makes New group ask to discard', async () => {
    const user = userEvent.setup();
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    await user.click(screen.getByRole('radio', { name: 'types.event' }));
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));

    expect(screen.getByRole('alertdialog', { name: 'overlays.discardTitle' })).toBeTruthy();
});

test('GRP-019 New group shows the picked type default cover with its caption until a cover file is picked', async () => {
    const user = userEvent.setup();
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });

    createGroup.mockResolvedValue({ ...group, name: 'Us', type: 'COUPLE', coverUrl: null });
    uploadGroupCover.mockResolvedValue({ ...group, type: 'COUPLE' });
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await openCoverRow(user);

    await user.click(screen.getByRole('radio', { name: 'types.couple' }));
    expect(defaultCoverType()).toBe('COUPLE');
    const caption = screen.getByText('modal.cover.defaultCaption:types.couple');
    // The caption describes the picker, after its hint.
    expect(coverInput().getAttribute('aria-describedby')?.endsWith(` ${caption.id}`)).toBe(true);
    // The art is decorative; the add-photo control keeps its name over it.
    await waitFor(() => {
        expect(document.querySelector('[data-cover-type] svg[aria-hidden="true"]')).not.toBeNull();
    });
    expect(screen.getByLabelText(COVER_INPUT_NAME)).toBe(coverInput());
    expect(screen.queryByRole('img', { name: 'modal.cover.previewLabel' })).toBeNull();
    // A default cover is not a picked file: nothing to remove.
    expect(screen.queryByRole('button', { name: 'field.photo.remove' })).toBeNull();

    // A picked file wins over the default cover, whatever type is picked after it.
    await user.upload(coverInput(), file);
    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
    expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
        'src',
        'blob:group-cover-preview',
    );
    expect(defaultCoverType()).toBeUndefined();
    expect(screen.queryByText(/modal\.cover\.defaultCaption/)).toBeNull();
});

test('GRP-019 New group sends no default cover: no cover url in the create request, no upload', async () => {
    const user = userEvent.setup();
    createGroup.mockResolvedValue({ ...group, name: 'Lisbon', type: 'TRIP', coverUrl: null });
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Lisbon');
    await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

    await waitFor(() => {
        expect(createGroup).toHaveBeenCalledWith({ name: 'Lisbon', type: 'TRIP' });
    });
    expect(uploadGroupCover).not.toHaveBeenCalled();
});

test('GRP-025 Edit group opens with the group type picked and sends a changed type', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, type: 'EVENT' });
    renderModal('update');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    expect(screen.getByRole('radiogroup', { name: EDIT_TYPE_LABEL })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'types.trip' }).getAttribute('aria-checked')).toBe(
        'true',
    );

    await user.click(screen.getByRole('radio', { name: 'types.event' }));
    await user.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));

    await waitFor(() => {
        expect(updateGroup).toHaveBeenCalledWith(group.id, {
            name: group.name,
            description: group.description,
            type: 'EVENT',
        });
    });
    expect(uploadGroupCover).not.toHaveBeenCalled();
});

test('GRP-025 Edit group: a type change is unsaved input; picking the opened type back is not', async () => {
    const user = userEvent.setup();
    renderModal('update');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    await user.click(screen.getByRole('radio', { name: 'types.teams' }));
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));
    expect(screen.getByRole('alertdialog', { name: 'overlays.discardTitle' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'buttons.cancel' }));

    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    await user.click(screen.getByRole('button', { name: 'buttons.close' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('GRP-025 Edit group keeps the type unsent when unchanged (an unknown server type stays as stored)', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, name: 'Renamed' });
    renderModal('update');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });
    await user.clear(nameInput);
    await user.type(nameInput, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));

    await waitFor(() => {
        expect(updateGroup).toHaveBeenCalledWith(group.id, {
            name: 'Renamed',
            description: group.description,
        });
    });
});

test('GRP-019 Edit group: an uploaded cover is kept on a type change, no default cover', async () => {
    const user = userEvent.setup();

    renderModal('update');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await user.click(screen.getByRole('radio', { name: 'types.couple' }));

    fireEvent.load(screen.getByAltText('modal.cover.previewLabel'));
    expect(screen.getByRole('img', { name: 'modal.cover.previewLabel' })).toHaveProperty(
        'src',
        group.coverUrl,
    );
    expect(defaultCoverType()).toBeUndefined();
    expect(screen.queryByText(/modal\.cover\.defaultCaption/)).toBeNull();
});

test('GRP-019 Edit group without an uploaded cover shows the group type default cover, then the picked one; none is sent', async () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, coverUrl: null, type: 'COUPLE' });

    renderModal('update', { ...group, coverUrl: null });
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    expect(screen.queryByRole('img', { name: 'modal.cover.previewLabel' })).toBeNull();
    expect(defaultCoverType()).toBe('TRIP');
    expect(screen.getByText('modal.cover.defaultCaption:types.trip')).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'types.couple' }));
    expect(defaultCoverType()).toBe('COUPLE');
    expect(screen.getByText('modal.cover.defaultCaption:types.couple')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    await waitFor(() => {
        expect(updateGroup).toHaveBeenCalledWith(group.id, {
            name: group.name,
            description: group.description,
            type: 'COUPLE',
        });
    });
    expect(uploadGroupCover).not.toHaveBeenCalled();
});

test('GRP-025 Edit group: a type change, then a failed cover upload; Try again closes the form with one update', async () => {
    const user = userEvent.setup();
    const otherGroup: Group = { ...group, type: 'OTHER' };
    const tripGroup: Group = { ...group, type: 'TRIP' };
    const modal = (editedGroup: Group) => (
        <MemoryRouter initialEntries={['/dashboard']}>
            <CreateUpdateGroupModal type="update" group={toTestGroup(editedGroup)}>
                <button type="button">{OPEN_MODAL_LABEL}</button>
            </CreateUpdateGroupModal>
        </MemoryRouter>
    );

    const errorLog = spyExpectedErrorLog(COVER_UPLOAD_ERROR_LOG);
    updateGroup.mockResolvedValue(tripGroup);
    uploadGroupCover
        .mockRejectedValueOnce(new Error('Cover upload failed'))
        .mockResolvedValueOnce({ ...tripGroup, coverUrl: 'https://cdn/new.webp' });
    const { rerender } = render(modal(otherGroup));
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    await user.upload(coverInput(), new File(['cover'], 'cover.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'common:buttons.saveGroup' }));
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('toasts:group.coverUploadError');
    });
    expect(updateGroup).toHaveBeenCalledWith(group.id, {
        name: group.name,
        description: group.description,
        type: 'TRIP',
    });

    // The successful update refreshes the group from the cache: the opened group is now TRIP.
    rerender(modal(tripGroup));
    await user.click(screen.getByRole('button', { name: 'field.photo.retry' }));

    await waitFor(() => {
        expect(uploadGroupCover).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(updateGroup).toHaveBeenCalledOnce();
    // The one failed upload is logged once.
    await expectErrorLogged(errorLog, COVER_UPLOAD_ERROR_LOG);
});

test('GRP-025 Edit group shows the type note under the chips; New group does not', async () => {
    const user = userEvent.setup();
    const { unmount } = renderModal('update');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    const note = screen.getByText('modal.type.editNote');
    expect(
        screen.getByRole('radiogroup', { name: EDIT_TYPE_LABEL }).getAttribute('aria-describedby'),
    ).toBe(note.id);

    unmount();
    renderModal('create');
    await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    expect(screen.getByRole('radiogroup', { name: TYPE_LABEL })).toBeTruthy();
    expect(screen.queryByText('modal.type.editNote')).toBeNull();
    expect(
        screen.getByRole('radiogroup', { name: TYPE_LABEL }).hasAttribute('aria-describedby'),
    ).toBe(false);
});

describe('GRP-007 Add friends in New group', () => {
    let lastModal: ReturnType<typeof renderModal> | undefined;

    const openWithFriends = async () => {
        knownFriends = [wireFriend('sam', 'Sam'), wireFriend('riley', 'Riley')];
        const user = userEvent.setup();

        lastModal = renderModal('create');
        await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
        await screen.findByRole('group', { name: 'friendPicker.frequent' });
        return user;
    };

    test('GRP-007 the Add friends section follows the fields and nothing is focused on open', async () => {
        await openWithFriends();

        const section = screen.getByRole('region', {
            name: 'modal.friends.label modal.friends.optional',
        });
        const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

        expect(
            nameInput.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.toBe(0);
        expect(within(section).getAllByRole('button', { pressed: false })).toHaveLength(2);
        expect(document.activeElement?.tagName).not.toBe('INPUT');
        expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
    });

    test('GRP-007 picks are sent as memberIds; the toast names who is in the group, no invite step', async () => {
        const user = await openWithFriends();

        createGroup.mockResolvedValue({
            ...group,
            members: [{ user: group.creator, balancesByCurrency: {} }, memberOf('sam', 'Sam')],
        });
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        expect(screen.getByText('modal.friends.joinNow')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
        });
        expect(createGroup).toHaveBeenCalledWith({
            name: 'Trip',
            type: 'OTHER',
            memberIds: ['sam'],
        });
        expect(toast.success).toHaveBeenCalledWith('toasts:group.createdWithFriends:Sam Example');
        expect(toast.success).not.toHaveBeenCalledWith('toasts:group.created');
        // Board 4 a: friends were added, so the group opens without the InviteSheet.
        expect(screen.getByTestId('location').dataset.state).not.toBe(
            JSON.stringify(NEW_GROUP_NAV_STATE),
        );
    });

    // #1307: Миша is the ChipIn display name, Syllik the OAuth first name the user cannot change.
    const misha = {
        ...wireFriend('misha', 'Syllik'),
        user: { ...wireFriend('misha', 'Syllik').user, displayName: 'Миша' },
    };

    const openWithMisha = async (answer: () => Response) => {
        knownFriends = [misha];
        server.use(http.post('*/groups', answer));
        const user = userEvent.setup();

        renderModal('create');
        await user.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
        await screen.findByRole('group', { name: 'friendPicker.frequent' });
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        return user;
    };

    test('GRP-007 #1307 the grid cell and the created toast name a friend by the display name, not the OAuth first name', async () => {
        const user = await openWithMisha(() =>
            HttpResponse.json({
                ...group,
                members: [
                    { user: group.creator, balancesByCurrency: {} },
                    { user: misha.user, balancesByCurrency: {} },
                ],
            }),
        );
        const cell = screen.getByRole('button', { name: 'Миша' });

        expect(within(cell).getByText('Миша')).toBeTruthy();
        expect(screen.queryByText('Syllik')).toBeNull();

        await user.click(cell);
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith('toasts:group.createdWithFriends:Миша');
        });
    });

    test('GRP-007 GRP-003 #1307 a refused friend is named above the form by the display name', async () => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);
        const user = await openWithMisha(() =>
            HttpResponse.json(
                { code: 'GROUP.USER_NOT_CONNECTED', details: { memberIds: ['misha'] } },
                { status: 400 },
            ),
        );

        await user.click(screen.getByRole('button', { name: 'Миша' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        expect((await screen.findByRole('alert')).textContent).toContain(
            'modal.friends.notConnectedTitle:Миша',
        );
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
    });

    test('GRP-007 a pick makes New group ask to discard', async () => {
        const user = await openWithFriends();

        await user.click(screen.getByRole('button', { name: 'Riley Example' }));
        await user.click(screen.getByRole('button', { name: 'buttons.close' }));

        expect(await screen.findByRole('alertdialog')).toBeTruthy();
    });

    test('GRP-007 GRP-003 a refused friend leaves the selection, is named above the form, and one tap retries', async () => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);
        const user = await openWithFriends();
        const bodies: unknown[] = [];
        let refuse = true;

        server.use(
            http.post('*/groups', async ({ request }) => {
                bodies.push(await request.json());
                if (refuse) {
                    refuse = false;
                    return HttpResponse.json(
                        { code: 'GROUP.USER_NOT_CONNECTED', details: { memberIds: ['sam'] } },
                        { status: 400 },
                    );
                }
                return HttpResponse.json({
                    ...group,
                    members: [
                        { user: group.creator, balancesByCurrency: {} },
                        memberOf('riley', 'Riley'),
                    ],
                });
            }),
        );
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'Riley Example' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        const banner = await screen.findByRole('alert');

        expect(banner.textContent).toContain('modal.friends.notConnectedTitle');
        expect(banner.textContent).toContain('modal.friends.notConnectedBody');
        // The banner is above the form; the group is not created and the form stays.
        expect(
            banner.compareDocumentPosition(
                screen.getByRole('textbox', { name: 'common:fields.groupName' }),
            ) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.toBe(0);
        expect(screen.getByTestId('location').textContent).toBe('/dashboard');
        expect(toast.error).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Sam Example' })).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Riley Example' }).getAttribute('aria-pressed'),
        ).toBe('true');
        expect(screen.getByRole('textbox', { name: 'common:fields.groupName' })).toHaveProperty(
            'value',
            'Trip',
        );

        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
        });
        expect(bodies).toEqual([
            { name: 'Trip', type: 'OTHER', memberIds: ['sam', 'riley'] },
            { name: 'Trip', type: 'OTHER', memberIds: ['riley'] },
        ]);
        // Only the refused create was logged; the retry succeeded.
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
    });

    // The first create gets no answer (a network error); the next ones answer with `next` (Sam
    // in the group). `GET /groups` lists `before` until a create was sent, then `after` (or
    // answers with `listAfter`); `log` records the reads and the creates in order.
    const serveUnanswered = ({
        before = [],
        after = [],
        listAfter,
        lostCreates = 1,
        next = () =>
            HttpResponse.json({
                ...group,
                members: [{ user: group.creator, balancesByCurrency: {} }, memberOf('sam', 'Sam')],
            }),
    }: {
        /** `'error'`: the reads before a create fail. */
        before?: readonly Group[] | 'error';
        after?: readonly Group[];
        listAfter?: () => Promise<Response> | Response;
        next?: () => Promise<Response> | Response;
        /** How many creates in a row get no answer. */
        lostCreates?: number;
    } = {}) => {
        const bodies: unknown[] = [];
        const log: string[] = [];

        server.use(
            http.post('*/groups', async ({ request }) => {
                log.push('POST');
                bodies.push(await request.json());
                return bodies.length <= lostCreates ? HttpResponse.error() : next();
            }),
            http.get('*/groups', () => {
                log.push('GET');
                if (bodies.length === 0) {
                    return before === 'error'
                        ? HttpResponse.json({ code: 'SYSTEM.INTERNAL' }, { status: 400 })
                        : HttpResponse.json({ items: before, nextCursor: null });
                }
                return listAfter
                    ? listAfter()
                    : HttpResponse.json({ items: after, nextCursor: null });
            }),
        );
        return { bodies, log };
    };

    const nowSeconds = () => Math.floor(Date.now() / 1000);

    // The groups list loaded before the first create (the picker reads it): the ids a lost
    // create is told apart from.
    const loadGroupsList = async () => {
        await act(async () => {
            await getDefaultTestQueryClient().refetchQueries({
                queryKey: groupsListQueryOptions().queryKey,
            });
        });
    };

    // Returns the spy on the failed create's log, for a test that fails again.
    const failOnce = async (user: ReturnType<typeof userEvent.setup>, log: string[]) => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);

        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(1);
        });
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
        // Only what follows the failure.
        log.length = 0;
        return errorLog;
    };

    const retryAction = (call = 0): ToastAction => {
        const [message, options] = vi.mocked(toast.error).mock.calls[call] ?? [];
        const action = options?.action;

        // #1101 board 3 c: the connection toast with Retry, not the generic error.
        expect(message).toBe('toasts:group.createNetworkError');
        if (!isToastAction(action)) {
            throw new Error('The connection toast has no Retry');
        }
        expect(action.label).toBe('friendPicker.retry');
        return action;
    };

    const heldUntilReleased = () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>(resolve => {
            release = resolve;
        });

        return { held, release: () => release() };
    };

    test('GRP-007 no answer: the form and picks stay; Retry re-reads the groups and, with no lost create, sends the form as edited', async () => {
        const user = await openWithFriends();
        // Neither is the lost create: the user's own was listed before the create, the other is
        // not the user's.
        const older = { ...group, id: 'older', name: 'Trip', createdAt: nowSeconds() };
        const { bodies, log } = serveUnanswered({
            before: [older],
            after: [
                older,
                { ...group, id: 'theirs', name: 'Trip', role: 'MEMBER', createdAt: nowSeconds() },
            ],
        });

        await loadGroupsList();
        await failOnce(user, log);
        const retry = retryAction();

        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByTestId('location').textContent).toBe('/dashboard');
        expect(
            screen.getByRole('button', { name: 'Sam Example' }).getAttribute('aria-pressed'),
        ).toBe('true');

        // Edited between the failure and Retry: the resend carries the new name and picks.
        const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

        await user.clear(nameInput);
        await user.type(nameInput, 'Lisbon');
        await user.click(screen.getByRole('button', { name: 'Riley Example' }));

        act(() => {
            retry.onClick();
        });

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
        });
        expect(log).toEqual(['GET', 'POST']);
        expect(bodies).toEqual([
            { name: 'Trip', type: 'OTHER', memberIds: ['sam'] },
            { name: 'Lisbon', type: 'OTHER', memberIds: ['sam', 'riley'] },
        ]);
        expect(toast.error).toHaveBeenCalledTimes(1);
    });

    test('GRP-007 Retry opens the own group of the sent name that was not listed before, whatever its date, without a second create', async () => {
        const user = await openWithFriends();
        // Told by its id, not by the clock: its createdAt is long ago; its name differs only in
        // spaces.
        const lost = {
            ...group,
            id: 'lost-create',
            name: '  Trip ',
            createdAt: 1,
            members: [{ user: group.creator, balancesByCurrency: {} }, memberOf('sam', 'Sam')],
        };
        const listed = { ...group, id: 'listed', name: 'Trip', createdAt: nowSeconds() };
        const { bodies, log } = serveUnanswered({ before: [listed], after: [listed, lost] });

        await loadGroupsList();
        await failOnce(user, log);
        act(() => {
            retryAction().onClick();
        });

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe('/group/lost-create');
        });
        expect(log).toEqual(['GET']);
        expect(bodies).toEqual([{ name: 'Trip', type: 'OTHER', memberIds: ['sam'] }]);
        // The edits after the failure were not sent: the toast says the group exists.
        expect(toast.info).toHaveBeenCalledWith('toasts:group.createdAlready');
    });

    test('GRP-007 with no groups list loaded before the create, only a group of the last 5 minutes counts as the lost create', async () => {
        const old = { ...group, id: 'old', name: 'Trip', createdAt: nowSeconds() - 600 };
        // The list never loads before the create.
        const { bodies, log } = serveUnanswered({ before: 'error', after: [old] });
        const user = await openWithFriends();

        expect(getDefaultTestQueryClient().getQueryData(groupsListQueryOptions().queryKey)).toBe(
            undefined,
        );
        await failOnce(user, log);
        act(() => {
            retryAction().onClick();
        });

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
        });
        // The check's read, then the create (the list, never loaded, may be read again after).
        expect(log.slice(0, 2)).toEqual(['GET', 'POST']);
        expect(bodies).toHaveLength(2);
    });

    test('GRP-007 after no answer the primary reads the groups first; Create and Retry while a create is pending send one create', async () => {
        const user = await openWithFriends();
        const { held, release } = heldUntilReleased();
        const { bodies, log } = serveUnanswered({
            next: async () => {
                await held;
                return HttpResponse.json({
                    ...group,
                    members: [
                        { user: group.creator, balancesByCurrency: {} },
                        memberOf('sam', 'Sam'),
                    ],
                });
            },
        });

        await failOnce(user, log);
        const retry = retryAction();

        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
        await waitFor(() => {
            expect(bodies).toHaveLength(2);
        });
        expect(log).toEqual(['GET', 'POST']);
        // From the check through the create the modal stays busy: close does nothing.
        await user.click(screen.getByRole('button', { name: 'buttons.close' }));
        expect(screen.queryByRole('alertdialog')).toBeNull();
        act(() => {
            retry.onClick();
        });
        release();

        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
        });
        expect(log).toEqual(['GET', 'POST']);
        expect(bodies).toHaveLength(2);
    });

    test('GRP-007 a failed groups read sends nothing and shows the connection toast with Retry again', async () => {
        const user = await openWithFriends();
        const { bodies, log } = serveUnanswered({
            listAfter: () => HttpResponse.json({ code: 'SYSTEM.INTERNAL' }, { status: 500 }),
        });

        await failOnce(user, log);
        act(() => {
            retryAction().onClick();
        });

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(2);
        });
        retryAction(1);
        expect(log).toEqual(['GET']);
        expect(bodies).toHaveLength(1);
        expect(screen.getByTestId('location').textContent).toBe('/dashboard');
    });

    test('GRP-007 offline, Retry reads and sends nothing: the connection toast shows again at once', async () => {
        const user = await openWithFriends();
        const { bodies, log } = serveUnanswered();

        await failOnce(user, log);
        act(() => {
            onlineManager.setOnline(false);
        });
        try {
            act(() => {
                retryAction().onClick();
            });

            await waitFor(() => {
                expect(toast.error).toHaveBeenCalledTimes(2);
            });
            retryAction(1);
            expect(log).toEqual([]);
            expect(bodies).toHaveLength(1);
        } finally {
            act(() => {
                onlineManager.setOnline(true);
            });
        }
    });

    test('GRP-007 a renamed resend that also got no answer: Retry still finds the group the first name made', async () => {
        const user = await openWithFriends();
        const lost = { ...group, id: 'lost-trip', name: 'Trip', createdAt: 1 };
        const { bodies, log } = serveUnanswered({ after: [lost], lostCreates: 2 });

        await loadGroupsList();
        // The first read after the first create must not find it yet.
        let isTripListed = false;

        server.use(
            http.get('*/groups', () => {
                log.push('GET');
                return HttpResponse.json({ items: isTripListed ? [lost] : [], nextCursor: null });
            }),
        );
        const errorLog = await failOnce(user, log);

        const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });

        await user.clear(nameInput);
        await user.type(nameInput, 'Lisbon');
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(2);
        });
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG, 2);
        expect(log).toEqual(['GET', 'POST']);

        isTripListed = true;
        act(() => {
            retryAction(1).onClick();
        });
        await waitFor(() => {
            expect(screen.getByTestId('location').textContent).toBe('/group/lost-trip');
        });
        expect(bodies).toEqual([
            { name: 'Trip', type: 'OTHER', memberIds: ['sam'] },
            { name: 'Lisbon', type: 'OTHER', memberIds: ['sam'] },
        ]);
    });

    test('GRP-007 a groups read with no reply in 10 s counts as failed: Retry shows again and the modal unlocks', async () => {
        const user = await openWithFriends();
        const { held, release } = heldUntilReleased();
        const { bodies, log } = serveUnanswered({
            listAfter: async () => {
                await held;
                return HttpResponse.json({ items: [], nextCursor: null });
            },
        });

        await failOnce(user, log);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            act(() => {
                retryAction().onClick();
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(10_000 - 1);
            });
            expect(toast.error).toHaveBeenCalledTimes(1);
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1);
            });
        } finally {
            vi.useRealTimers();
        }

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(2);
        });
        retryAction(1);
        expect(log).toEqual(['GET']);
        expect(bodies).toHaveLength(1);
        // The timed-out read leaves no cached entry behind.
        expect(
            getDefaultTestQueryClient().getQueryCache().find({ queryKey: GROUPS_FRESH_READ_KEY }),
        ).toBeUndefined();
        // Not busy any more: close asks to discard the filled-in form.
        await user.click(screen.getByRole('button', { name: 'buttons.close' }));
        expect(await screen.findByRole('alertdialog')).toBeTruthy();
        release();
    });

    test('GRP-007 while Retry reads the groups the form cannot be closed; a form gone meanwhile sends nothing', async () => {
        const user = await openWithFriends();
        const { held, release } = heldUntilReleased();
        const { bodies, log } = serveUnanswered({
            listAfter: async () => {
                await held;
                return HttpResponse.json({ items: [], nextCursor: null });
            },
        });

        await failOnce(user, log);
        act(() => {
            retryAction().onClick();
        });
        await waitFor(() => {
            expect(log).toEqual(['GET']);
        });

        // Busy: the close control dismisses nothing.
        await user.click(screen.getByRole('button', { name: 'buttons.close' }));
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getByRole('textbox', { name: 'common:fields.groupName' })).toBeTruthy();

        lastModal?.unmount();
        release();
        await act(async () => {
            await held;
            await new Promise(resolve => setTimeout(resolve, 50));
        });

        expect(log).toEqual(['GET']);
        expect(bodies).toHaveLength(1);
        expect(toast.error).toHaveBeenCalledTimes(1);
    });

    test.each([
        [
            'a backend refusal',
            () => HttpResponse.json({ code: 'VALIDATION.FAILED' }, { status: 400 }),
        ],
        ['a codeless 500', () => HttpResponse.json({}, { status: 500 })],
        ['an unreadable 502', () => new HttpResponse('<html>Bad gateway</html>', { status: 502 })],
    ])('GRP-007 %s keeps the generic toast with no Retry, and the picks', async (_, respond) => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);
        const user = await openWithFriends();
        const bodies: unknown[] = [];

        server.use(
            http.post('*/groups', async ({ request }) => {
                bodies.push(await request.json());
                return respond();
            }),
        );
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(1);
        });
        expect(vi.mocked(toast.error).mock.calls[0]).toEqual(['toasts:group.createError']);
        expect(bodies).toHaveLength(1);
        expect(
            screen.getByRole('button', { name: 'Sam Example' }).getAttribute('aria-pressed'),
        ).toBe('true');
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
    });

    const refuseOnce = (status: number, code: string, ids: readonly string[]) => {
        const bodies: unknown[] = [];

        server.use(
            http.post('*/groups', async ({ request }) => {
                bodies.push(await request.json());
                return HttpResponse.json({ code, details: { memberIds: ids } }, { status });
            }),
        );
        return bodies;
    };

    test('GRP-007 USER.NOT_FOUND (404) refuses like not connected: the id leaves, the banner names them', async () => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);
        const user = await openWithFriends();
        const bodies = refuseOnce(404, 'USER.NOT_FOUND', ['sam']);

        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        const banner = await screen.findByRole('alert');

        expect(banner.textContent).toContain('modal.friends.notConnectedTitle');
        expect(screen.queryByRole('button', { name: 'Sam Example' })).toBeNull();
        expect(screen.getByTestId('location').textContent).toBe('/dashboard');
        expect(toast.error).not.toHaveBeenCalled();
        expect(bodies).toEqual([{ name: 'Trip', type: 'OTHER', memberIds: ['sam'] }]);
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
    });

    test('GRP-007 refused ids that are not among the friends get the generic banner title', async () => {
        const errorLog = spyExpectedErrorLog(CREATE_ERROR_LOG);
        const user = await openWithFriends();

        refuseOnce(400, 'GROUP.USER_NOT_CONNECTED', ['stranger']);
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

        const banner = await screen.findByRole('alert');

        expect(banner.textContent).toContain('modal.friends.notConnectedTitleUnknown');
        expect(
            screen.getByRole('button', { name: 'Sam Example' }).getAttribute('aria-pressed'),
        ).toBe('true');
        await expectErrorLogged(errorLog, CREATE_ERROR_LOG);
    });

    test('GRP-007 a pick the reloaded friends list no longer has is neither shown nor sent', async () => {
        const user = await openWithFriends();

        createGroup.mockResolvedValue(group);
        await user.type(screen.getByRole('textbox', { name: 'common:fields.groupName' }), 'Trip');
        await user.click(screen.getByRole('button', { name: 'Sam Example' }));
        await user.click(screen.getByRole('button', { name: 'Riley Example' }));

        knownFriends = [wireFriend('riley', 'Riley')];
        await act(() =>
            getDefaultTestQueryClient().invalidateQueries({ queryKey: usersKeys.known() }),
        );
        await waitFor(() => {
            expect(screen.queryByRole('button', { name: 'Sam Example' })).toBeNull();
        });

        await user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
        await waitFor(() => {
            expect(createGroup).toHaveBeenCalledWith({
                name: 'Trip',
                type: 'OTHER',
                memberIds: ['riley'],
            });
        });
    });
});

// #1180 board c: New group as a full-screen task, then the new group with its InviteSheet.
test('#1180 New group: type chips, the name with its helper, the cover row collapsed; nothing focused', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));

    expect(screen.getByRole('radiogroup', { name: 'modal.type.label' })).toBeTruthy();
    const nameInput = screen.getByRole('textbox', { name: 'common:fields.groupName' });
    expect(nameInput.getAttribute('placeholder')).toBe('modal.fields.namePlaceholder');
    expect(screen.getByText('modal.fields.nameHint')).toBeTruthy();
    // No keyboard opens by itself: the field is not focused on open.
    expect(document.activeElement).not.toBe(nameInput);
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    const coverRow = screen.getByRole('button', { name: /^modal\.cover\.add/ });
    expect(coverRow.textContent).toContain('modal.cover.addDescription');
    expect(coverRow.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('input[type="file"]')).toBeNull();

    await openCoverRow(interaction);
    expect(coverRow.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText(COVER_INPUT_NAME)).toBeTruthy();
});

test('#1180 #1025 GRP-002 New group: Create is dimmed with a calm hint until there is a name', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    const create = screen.getByRole('button', { name: 'common:buttons.createGroup' });
    const name = screen.getByRole('textbox', { name: 'common:fields.groupName' });

    // Never native disabled (Tab and screen readers skip it): aria-disabled, described by the hint.
    expect(create).toHaveProperty('disabled', false);
    expect(create.getAttribute('aria-disabled')).toBe('true');
    const hint = screen.getByText('modal.fields.createHint');
    expect(create.getAttribute('aria-describedby')).toBe(hint.id);
    // Nothing invalid or announced on open.
    expect(name.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    await interaction.type(name, '  ');
    expect(create.getAttribute('aria-disabled')).toBe('true');
    await interaction.type(name, 'Lisbon');
    expect(create.getAttribute('aria-disabled')).toBeNull();
    expect(create.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('modal.fields.createHint')).toBeNull();
});

test('#1025 GRP-002 a press on the dimmed Create shows the name error, sends nothing and keeps the focus', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    const create = screen.getByRole('button', { name: 'common:buttons.createGroup' });
    const name = screen.getByRole('textbox', { name: 'common:fields.groupName' });
    const scrollIntoView = vi.spyOn(name, 'scrollIntoView');

    await interaction.click(create);

    expect(createGroup).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('modal.fields.nameRequired');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    // The error replaces the hint; no field is focused by code (#1123).
    expect(screen.queryByText('modal.fields.createHint')).toBeNull();
    expect(document.activeElement).toBe(create);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(create.getAttribute('aria-describedby')).toBe(`${name.id}-error`);

    await interaction.type(name, 'Lisbon');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(name.getAttribute('aria-invalid')).toBeNull();
});

test('#1025 GRP-002 leaving the empty name shows its error and hides the hint', async () => {
    const interaction = userEvent.setup();

    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    const name = screen.getByRole('textbox', { name: 'common:fields.groupName' });

    await interaction.click(name);
    expect(screen.queryByRole('alert')).toBeNull();
    await interaction.tab();

    expect(screen.getByRole('alert').textContent).toBe('modal.fields.nameRequired');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText('modal.fields.createHint')).toBeNull();
    const create = screen.getByRole('button', { name: 'common:buttons.createGroup' });
    expect(create.getAttribute('aria-disabled')).toBe('true');
    // The dimmed Create names the name error instead, so a later press is not silent.
    const describedBy = create.getAttribute('aria-describedby') ?? '';
    expect(describedBy).toBe(`${name.id}-error`);
    expect(document.getElementById(describedBy)?.textContent).toBe('modal.fields.nameRequired');
});

test('#1180 Q1 A: a created group opens with the new-group state, so its InviteSheet opens', async () => {
    const interaction = userEvent.setup();
    const createdGroup = { ...group, name: 'Lisbon trip' } satisfies Group;

    createGroup.mockResolvedValue(createdGroup);
    renderModal('create');
    await interaction.click(screen.getByRole('button', { name: OPEN_MODAL_LABEL }));
    await interaction.click(screen.getByRole('radio', { name: 'types.trip' }));
    await interaction.type(
        screen.getByRole('textbox', { name: 'common:fields.groupName' }),
        createdGroup.name,
    );
    await interaction.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));

    await waitFor(() => {
        expect(screen.getByTestId('location').textContent).toBe(`/group/${group.id}`);
    });
    expect(createGroup).toHaveBeenCalledWith({ name: 'Lisbon trip', type: 'TRIP' });
    // Board d: no "Group created" toast together with the InviteSheet.
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByTestId('location').dataset.state).toBe(JSON.stringify(NEW_GROUP_NAV_STATE));
});
