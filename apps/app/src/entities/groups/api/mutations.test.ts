import {
    hashKey,
    InfiniteQueryObserver,
    MutationObserver,
    type MutationObserverOptions,
    QueryObserver,
} from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { ApiGroupsResponse, Group as WireGroup } from 'api/chipin.types';
import { usersKeys } from 'entities/users';
import { getAuthSessionVersion, invalidateAuthSession } from 'helpers/authSession';
import { InvalidPathSegmentError } from 'shared/api/client';
import type { components } from 'shared/api/generated/schema';
import { apiInstance } from 'shared/api/http';
import { PAGE_LOADED_AT } from 'shared/api/queryClient';
import { clearUserData } from 'shared/offline/clearUserData';
import { cachesByUser } from 'shared/offline/userCaches';
import { domainPreview, wirePreview } from 'test/activityFixtures';
import { toTestGroup } from 'test/groupFixtures';
import { cachedGroupsList, groupsListData } from 'test/groupsList';
import { setupMswServer } from 'test/mswServer';
import { mountUserDashboardCache, type UserDashboardCache } from 'test/userDashboardCache';

import type { GroupActivityData } from '../model/groupActivity';
import type { Group } from '../model/types';

import {
    addGroupMembersMutationOptions,
    type AddGroupMembersParams,
    createGroupMutationOptions,
    type CreateGroupParams,
    type GroupWriteEffects,
    joinGroupMutationOptions,
    kickGroupMemberMutationOptions,
    type KickGroupMemberParams,
    leaveGroupMutationOptions,
    type LeaveGroupParams,
    removeGroupMutationOptions,
    updateGroupMutationOptions,
    type UpdateGroupParams,
    uploadGroupCoverMutationOptions,
    type UploadGroupCoverParams,
} from './mutations';
import {
    groupActivityQueryOptions,
    groupDetailQueryOptions,
    groupsKeys,
    groupsListQueryOptions,
} from './queries';

type CreateGroupRequest = components['schemas']['CreateGroupRequest'];

const server = setupMswServer();

// The server's answers, as the test sets them: a rejection with a `response.status` answers that
// status, any other one fails the request (a network error).
const readList = vi.fn<() => Promise<ApiGroupsResponse>>();
const readGroup = vi.fn<(groupId: string) => Promise<WireGroup>>();
const readActivity = vi.fn<(groupId: string) => Promise<unknown>>();
const createWrite = vi.fn<(body: unknown) => Promise<WireGroup>>();
const updateWrite = vi.fn<(groupId: string, body: unknown) => Promise<WireGroup>>();
const coverWrite = vi.fn<(groupId: string) => Promise<WireGroup>>();
const joinWrite = vi.fn<(inviteToken: string) => Promise<WireGroup>>();
const leaveWrite = vi.fn<(groupId: string, body: unknown) => Promise<void>>();
const kickWrite = vi.fn<(groupId: string, userId: string) => Promise<void>>();
const addMembersWrite = vi.fn<(groupId: string, body: unknown) => Promise<WireGroup>>();
const removeWrite = vi.fn<(groupId: string) => Promise<void>>();

const statusOf = (error: unknown): number | undefined =>
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof error.response === 'object' &&
    error.response !== null &&
    'status' in error.response &&
    typeof error.response.status === 'number'
        ? error.response.status
        : undefined;

const answer = (read: () => Promise<unknown>): Promise<Response> =>
    read().then(
        body =>
            body === undefined ? new HttpResponse(null, { status: 204 }) : HttpResponse.json(body),
        (error: unknown) => {
            const status = statusOf(error);

            return status === undefined
                ? HttpResponse.error()
                : HttpResponse.json({ code: 'DENIED' }, { status });
        },
    );

const creator = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    firstName: 'Alice',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: 'Berlin trip expenses',
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: {
        items: [],
        nextCursor: null,
    },
} satisfies WireGroup;

const effects = {
    onGroupGone: vi.fn<GroupWriteEffects['onGroupGone']>(() => Promise.resolve()),
    onMembersChanged: vi.fn<GroupWriteEffects['onMembersChanged']>(() => Promise.resolve()),
};

let userCache: UserDashboardCache;
let stopWatchingList: () => void;
// A load of the list (as a mounted reader's refetch).
let refetchList: () => Promise<unknown>;

const run = <TData, TVariables, TContext>(
    options: MutationObserverOptions<TData, Error, TVariables, TContext>,
    variables: TVariables,
): Promise<TData> => new MutationObserver(userCache.client, options).mutate(variables);

const session = () => ({ sessionVersion: getAuthSessionVersion() });

// The writes as a hook sends them: the variables with the session they were made in.
const write = {
    create: (params: CreateGroupParams) =>
        run(createGroupMutationOptions(), { ...params, ...session() }),
    update: (params: UpdateGroupParams) =>
        run(updateGroupMutationOptions(), { ...params, ...session() }),
    cover: (params: UploadGroupCoverParams) =>
        run(uploadGroupCoverMutationOptions(), { ...params, ...session() }),
    join: (inviteToken: string) => run(joinGroupMutationOptions(), { inviteToken, ...session() }),
    leave: (params: LeaveGroupParams) =>
        run(leaveGroupMutationOptions(effects), { ...params, ...session() }),
    addMembers: (params: AddGroupMembersParams) =>
        run(addGroupMembersMutationOptions(effects), { ...params, ...session() }),
    kick: (params: KickGroupMemberParams) =>
        run(kickGroupMemberMutationOptions(effects), { ...params, ...session() }),
    remove: (groupId: string) =>
        run(removeGroupMutationOptions(effects), { groupId, ...session() }),
};

const coverFile = () => new File(['cover'], 'cover.webp', { type: 'image/webp' });

// The cover upload as the transport gets it (its request config), answered with `group`; any
// other request goes to the server.
type RequestConfig = Parameters<typeof apiInstance.request>[0];

const captureCoverUpload = () => {
    const send = apiInstance.request.bind(apiInstance);
    const uploads: RequestConfig[] = [];

    vi.spyOn(apiInstance, 'request').mockImplementation((config: RequestConfig) => {
        if (config.method !== 'put') {
            return send(config);
        }
        uploads.push(config);
        return Promise.resolve({ data: group });
    });
    return uploads;
};

// The tab user's cached groups list.
const listGroups = () => cachedGroupsList(userCache.client);
// The domain groups the cache holds for groups the server gave.
const cached = (groups: WireGroup[]) => groups.map(toTestGroup);

const detailOf = (groupId: string) =>
    userCache.client.getQueryData<Group>(groupsKeys.detail(groupId));
const activityOf = (groupId: string) =>
    userCache.client.getQueryData<GroupActivityData>(groupsKeys.activity(groupId));
// A group page showing `shown` (its detail read before the test).
const seedDetail = (shown: WireGroup): void => {
    userCache.client.setQueryData(groupsKeys.detail(shown.id), toTestGroup(shown), {
        updatedAt: Date.now() - 1_000,
    });
};
// A detail read (the group page's load); its failure or cancellation is the test's to check.
const readDetail = (groupId: string): Promise<unknown> =>
    userCache.client
        .fetchQuery({ ...groupDetailQueryOptions(groupId), staleTime: 0 })
        .catch((error: unknown) => error);

// The list as a load finished a moment before the test leaves it: fresh, no request, and older
// than any group detail the test reads.
const seedList = (groups: WireGroup[]): void => {
    userCache.client.setQueryData(groupsKeys.list(), groupsListData(groups.map(toTestGroup)), {
        updatedAt: Date.now() - 1_000,
    });
};

const isKnownUsersInvalidated = () =>
    userCache.client.getQueryState(usersKeys.known())?.isInvalidated === true;

describe('group mutations', () => {
    beforeEach(() => {
        // The clock runs from a minute after the page loaded: the list seeded a second ago was
        // read in this page, not restored from the persisted cache (a mount reads that again, #724).
        vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
        vi.setSystemTime(PAGE_LOADED_AT + 60_000);
        vi.clearAllMocks();
        userCache = mountUserDashboardCache();
        userCache.client.setQueryData(usersKeys.known(), []);
        for (const fn of [
            readList,
            readGroup,
            readActivity,
            createWrite,
            updateWrite,
            coverWrite,
            joinWrite,
            leaveWrite,
            kickWrite,
            addMembersWrite,
            removeWrite,
        ]) {
            fn.mockReset();
        }
        leaveWrite.mockResolvedValue(undefined);
        kickWrite.mockResolvedValue(undefined);
        removeWrite.mockResolvedValue(undefined);
        readActivity.mockResolvedValue({ items: [], nextCursor: null });
        server.use(
            http.get('*/groups', () => answer(() => readList())),
            http.post('*/groups', ({ request }) =>
                answer(() => request.json().then(body => createWrite(body))),
            ),
            http.get('*/groups/:groupId/activity-previews', ({ params }) =>
                answer(() => readActivity(String(params.groupId))),
            ),
            http.get('*/groups/:groupId', ({ params }) =>
                answer(() => readGroup(String(params.groupId))),
            ),
            http.patch('*/groups/:groupId', ({ params, request }) =>
                answer(() =>
                    request.json().then(body => updateWrite(String(params.groupId), body)),
                ),
            ),
            http.delete('*/groups/:groupId', ({ params }) =>
                answer(() => removeWrite(String(params.groupId))),
            ),
            http.put('*/groups/:groupId/cover', ({ params }) =>
                answer(() => coverWrite(String(params.groupId))),
            ),
            http.post('*/groups/invite/:inviteToken', ({ params }) =>
                answer(() => joinWrite(String(params.inviteToken))),
            ),
            http.post('*/groups/:groupId/leave', ({ params, request }) =>
                answer(() => request.json().then(body => leaveWrite(String(params.groupId), body))),
            ),
            http.post('*/groups/:groupId/members', ({ params, request }) =>
                answer(() =>
                    request.json().then(body => addMembersWrite(String(params.groupId), body)),
                ),
            ),
            http.post('*/groups/:groupId/members/:userId/kick', ({ params }) =>
                answer(() => kickWrite(String(params.groupId), String(params.userId))),
            ),
        );
        seedList([]);
        // A mounted reader: invalidating the list reloads it.
        const listObserver = new InfiniteQueryObserver(userCache.client, groupsListQueryOptions());
        stopWatchingList = listObserver.subscribe(() => undefined);
        refetchList = () => listObserver.refetch();
        readList.mockResolvedValue({ items: [group], nextCursor: null });
    });

    afterEach(() => {
        stopWatchingList();
        userCache.dispose();
        vi.useRealTimers();
    });

    test('every group write is online only and never retried', () => {
        for (const options of [
            createGroupMutationOptions(),
            updateGroupMutationOptions(),
            uploadGroupCoverMutationOptions(),
            joinGroupMutationOptions(),
            leaveGroupMutationOptions(effects),
            addGroupMembersMutationOptions(effects),
            kickGroupMemberMutationOptions(effects),
            removeGroupMutationOptions(effects),
        ]) {
            expect(options.networkMode).toBe('online');
            expect(options.retry).toBe(false);
        }
    });

    test('a created group is listed once, becomes its detail and seeds its activity: no activity request', async () => {
        const existing = { ...group, name: 'Old name' } satisfies WireGroup;
        const created = {
            ...group,
            name: 'New name',
            recentActivities: { items: [wirePreview('p1')], nextCursor: 7 },
        } satisfies WireGroup;
        seedList([existing, existing]);
        createWrite.mockResolvedValue(created);

        const result = await write.create({ groupName: created.name });

        expect(createWrite).toHaveBeenCalledWith({ name: created.name, type: 'OTHER' });
        expect(result).toEqual(toTestGroup(created));
        expect(listGroups()).toEqual(cached([created]));
        expect(detailOf(created.id)).toEqual(toTestGroup(created));
        await vi.waitFor(() => {
            expect(activityOf(created.id)).toEqual({
                pages: [{ items: [domainPreview('p1')], nextCursor: 7 }],
                pageParams: [null],
            });
        });
        // Opening the group: the activity reader finds its first page fresh.
        const reader = new InfiniteQueryObserver(
            userCache.client,
            groupActivityQueryOptions(created.id, userCache.client),
        );
        const stop = reader.subscribe(() => undefined);
        await new Promise(resolve => setTimeout(resolve, 20));
        stop();
        expect(readActivity).not.toHaveBeenCalled();
    });

    test('a joined group seeds its activity when none is cached, as a detail read would', async () => {
        const joined = {
            ...group,
            role: 'MEMBER',
            recentActivities: { items: [wirePreview('p2')], nextCursor: null },
        } satisfies WireGroup;
        joinWrite.mockResolvedValue(joined);
        readList.mockResolvedValue({ items: [joined], nextCursor: null });

        await write.join(group.inviteToken);

        await vi.waitFor(() => {
            expect(activityOf(group.id)?.pages).toEqual([
                { items: [domainPreview('p2')], nextCursor: null },
            ]);
        });
        expect(readActivity).not.toHaveBeenCalled();
    });

    test('a create sends the description only when there is one', async () => {
        createWrite.mockResolvedValue(group);

        await write.create({ groupName: 'Trip', groupDescription: 'Berlin' });
        await write.create({ groupName: 'Trip', groupDescription: '' });

        expect(createWrite).toHaveBeenNthCalledWith(1, {
            name: 'Trip',
            description: 'Berlin',
            type: 'OTHER',
        });
        expect(createWrite).toHaveBeenNthCalledWith(2, { name: 'Trip', type: 'OTHER' });
    });

    test('GRP-007 a create sends memberIds only when friends were picked, as a CreateGroupRequest', async () => {
        createWrite.mockResolvedValue(group);

        await write.create({ groupName: 'Trip', memberIds: ['user-2', 'user-3'] });
        await write.create({ groupName: 'Trip', memberIds: [] });
        await write.create({ groupName: 'Trip' });

        // The contract: the bodies are `CreateGroupRequest`s of the generated schema.
        const withFriends = {
            name: 'Trip',
            type: 'OTHER',
            memberIds: ['user-2', 'user-3'],
        } satisfies CreateGroupRequest;
        const withoutFriends = { name: 'Trip', type: 'OTHER' } satisfies CreateGroupRequest;

        expect(createWrite).toHaveBeenNthCalledWith(1, withFriends);
        expect(createWrite).toHaveBeenNthCalledWith(2, withoutFriends);
        expect(createWrite).toHaveBeenNthCalledWith(3, withoutFriends);
    });

    test('GRP-007 GRP-003 a create refused for some members reloads the friends; another failure does not', async () => {
        const refusal = (code: string, status: number) =>
            server.use(
                http.post('*/groups', () =>
                    HttpResponse.json({ code, details: { memberIds: ['user-9'] } }, { status }),
                ),
            );

        refusal('GROUP.USER_NOT_CONNECTED', 400);
        await expect(write.create({ groupName: 'Trip', memberIds: ['user-9'] })).rejects.toThrow();
        await vi.waitFor(() => {
            expect(isKnownUsersInvalidated()).toBe(true);
        });

        // A macrotask lets a reload started by the failure land (cancel, then invalidate); the
        // refusal below shows it is long enough, so the last check cannot pass too early.
        const settle = () => new Promise(resolve => setTimeout(resolve, 0));

        userCache.client.setQueryData(usersKeys.known(), []);
        refusal('USER.NOT_FOUND', 404);
        await expect(write.create({ groupName: 'Trip', memberIds: ['user-9'] })).rejects.toThrow();
        await settle();
        expect(isKnownUsersInvalidated()).toBe(true);

        userCache.client.setQueryData(usersKeys.known(), []);
        server.use(
            http.post('*/groups', () =>
                HttpResponse.json({ code: 'VALIDATION.INVALID' }, { status: 400 }),
            ),
        );
        await expect(write.create({ groupName: 'Trip', memberIds: ['user-9'] })).rejects.toThrow();
        await settle();
        expect(isKnownUsersInvalidated()).toBe(false);
    });

    test('GRP-006 a create sends the picked type, and OTHER when none was picked', async () => {
        createWrite.mockResolvedValue(group);

        await write.create({ groupName: 'Lisbon', groupType: 'TRIP' });
        await write.create({ groupName: 'Misc' });

        expect(createWrite).toHaveBeenNthCalledWith(1, { name: 'Lisbon', type: 'TRIP' });
        expect(createWrite).toHaveBeenNthCalledWith(2, { name: 'Misc', type: 'OTHER' });
    });

    test('GRP-025 an update sends the type only when it is given', async () => {
        updateWrite.mockResolvedValue(group);
        readList.mockResolvedValue({ items: [group], nextCursor: null });

        await write.update({ groupId: group.id, groupType: 'FLATMATES' });
        await write.update({ groupId: group.id, groupName: 'Flat' });

        expect(updateWrite).toHaveBeenNthCalledWith(1, group.id, { type: 'FLATMATES' });
        expect(updateWrite).toHaveBeenNthCalledWith(2, group.id, { name: 'Flat' });
    });

    test('replaces the cached list entry and detail after a cover upload', async () => {
        const updatedGroup = { ...group, coverUrl: 'https://cdn.example.com/new.webp' };
        seedList([group]);
        seedDetail(group);
        coverWrite.mockResolvedValue(updatedGroup);
        readList.mockResolvedValue({ items: [updatedGroup], nextCursor: null });

        const result = await write.cover({ groupId: group.id, file: coverFile() });

        expect(result).toEqual(toTestGroup(updatedGroup));
        expect(listGroups()).toEqual(cached([updatedGroup]));
        expect(detailOf(group.id)).toEqual(toTestGroup(updatedGroup));
    });

    test('a cover upload writes only the uploaded group, not another one shown', async () => {
        const otherGroup = { ...group, id: 'group-2', name: 'Other Group' } satisfies WireGroup;
        const updatedGroup = { ...group, updatedAt: 2 } satisfies WireGroup;
        seedList([group, otherGroup]);
        seedDetail(otherGroup);
        coverWrite.mockResolvedValue(updatedGroup);
        readList.mockResolvedValue({ items: [group, otherGroup], nextCursor: null });

        await write.cover({ groupId: group.id, file: coverFile() });

        expect(listGroups()).toEqual(cached([updatedGroup, otherGroup]));
        expect(detailOf(otherGroup.id)).toEqual(toTestGroup(otherGroup));
        expect(detailOf(group.id)).toEqual(toTestGroup(updatedGroup));
    });

    test('a failed cover upload rejects and writes nothing', async () => {
        seedList([group]);
        seedDetail(group);
        coverWrite.mockRejectedValue({ response: { status: 413 } });

        await expect(write.cover({ groupId: group.id, file: coverFile() })).rejects.toMatchObject({
            status: 413,
        });
        expect(listGroups()).toEqual(cached([group]));
        expect(detailOf(group.id)).toEqual(toTestGroup(group));
    });

    test('a cover upload sends the file as multipart data and reports whole, bounded progress', async () => {
        const file = coverFile();
        const onProgress = vi.fn<(progress: number) => void>();
        const uploads = captureCoverUpload();

        const result = await write.cover({ groupId: group.id, file, onProgress });

        expect(result).toEqual(toTestGroup(group));
        expect(uploads).toHaveLength(1);
        const config = uploads[0];
        const body: unknown = config?.data;

        expect(config).toMatchObject({
            method: 'put',
            url: `/groups/${group.id}/cover`,
            headers: { 'Content-Type': 'multipart/form-data' },
        });
        expect(body).toBeInstanceOf(FormData);
        expect(body instanceof FormData ? [...body.entries()] : []).toEqual([['file', file]]);

        const report = (loaded: number, total?: number): void => {
            config?.onUploadProgress?.({
                loaded,
                total,
                bytes: loaded,
                lengthComputable: total !== undefined,
            });
        };
        // [loaded, total] → the whole percent, rounded down, never below 0 or above 100.
        report(0, 4);
        report(3, 4);
        report(2, 3);
        report(999, 1000);
        report(4, 4);
        report(5, 4);
        report(-1, 4);
        // No total (or an empty one): nothing to report.
        report(1);
        report(1, 0);

        expect(onProgress.mock.calls).toEqual([[0], [75], [66], [99], [100], [100], [0]]);
    });

    test('a cover upload without a progress listener ignores the progress events', async () => {
        const uploads = captureCoverUpload();

        await write.cover({ groupId: group.id, file: coverFile() });

        expect(uploads).toHaveLength(1);
        expect(() =>
            uploads[0]?.onUploadProgress?.({
                loaded: 1,
                total: 2,
                bytes: 1,
                lengthComputable: true,
            }),
        ).not.toThrow();
    });

    test('stores the canonical group returned after updating simplified debts', async () => {
        const updatedGroup = {
            ...group,
            updatedAt: 2,
            simplifyDebts: false,
            members: [
                ...group.members,
                {
                    user: { ...creator, id: 'user-2', displayName: 'Bob' },
                    balancesByCurrency: {
                        USD: { currency: 'USD', netBalance: -12 },
                        EUR: { currency: 'EUR', netBalance: 8 },
                    },
                },
            ],
        } satisfies WireGroup;
        seedList([group]);
        seedDetail(group);
        updateWrite.mockResolvedValue(updatedGroup);
        readList.mockResolvedValue({ items: [updatedGroup], nextCursor: null });

        const result = await write.update({ groupId: group.id, simplifyDebts: false });

        // `false` is sent, not dropped.
        expect(updateWrite).toHaveBeenCalledWith(group.id, { simplifyDebts: false });
        expect(result).toEqual(toTestGroup(updatedGroup));
        expect(listGroups()).toEqual(cached([updatedGroup]));
        expect(detailOf(group.id)).toEqual(toTestGroup(updatedGroup));
    });

    test('a failed update keeps the confirmed group', async () => {
        seedList([group]);
        seedDetail(group);
        updateWrite.mockRejectedValue({ response: { status: 400 } });

        await expect(
            write.update({ groupId: group.id, simplifyDebts: false }),
        ).rejects.toMatchObject({ status: 400 });
        expect(listGroups()).toEqual(cached([group]));
        expect(detailOf(group.id)).toEqual(toTestGroup(group));
    });

    test('a successful rejoin restores the group after a definitive detail denial', async () => {
        seedList([group]);
        seedDetail(group);
        readGroup.mockRejectedValue({ response: { status: 403 } });
        const rejoined = { ...group, role: 'MEMBER' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        readList.mockResolvedValue({ items: [rejoined], nextCursor: null });

        // #669: the denied read writes no other cache (a group page reloads the list itself).
        await readDetail(group.id);
        expect(listGroups()).toEqual(cached([group]));
        await write.join(group.inviteToken);

        expect(listGroups()).toEqual(cached([rejoined]));
        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
    });

    test('resolves a successful join when the groups refresh after it fails', async () => {
        const joined = { ...group, role: 'MEMBER' } satisfies WireGroup;
        joinWrite.mockResolvedValue(joined);
        readList.mockRejectedValueOnce(new Error('list failed'));

        const result = await write.join(group.inviteToken);

        expect(result).toEqual(toTestGroup(joined));
        expect(listGroups()).toContainEqual(toTestGroup(joined));
    });

    test('ignores an old detail success after a newer canonical rejoin', async () => {
        let resolveDetail: ((result: WireGroup) => void) | undefined;
        readGroup.mockImplementationOnce(
            () =>
                new Promise(resolve => {
                    resolveDetail = resolve;
                }),
        );
        const rejoined = { ...group, role: 'MEMBER', name: 'Joined again' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        readList.mockResolvedValue({ items: [rejoined], nextCursor: null });
        seedList([group]);
        seedDetail(group);

        const oldDetail = readDetail(group.id);
        await vi.waitFor(() => {
            expect(resolveDetail).toBeDefined();
        });
        await write.join(group.inviteToken);
        resolveDetail?.({ ...group, name: 'Outdated detail' });
        await oldDetail;

        expect(listGroups()).toEqual(cached([rejoined]));
        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
    });

    test('ignores an old detail denial after a successful rejoin of the same group', async () => {
        let rejectDetail: ((reason: unknown) => void) | undefined;
        readGroup.mockImplementationOnce(
            () =>
                new Promise((_resolve, reject) => {
                    rejectDetail = reject;
                }),
        );
        const rejoined = { ...group, role: 'MEMBER' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        readList.mockResolvedValue({ items: [rejoined], nextCursor: null });
        seedList([group]);
        seedDetail(group);

        const oldDetail = readDetail(group.id);
        await vi.waitFor(() => {
            expect(rejectDetail).toBeDefined();
        });
        await write.join(group.inviteToken);
        rejectDetail?.({ response: { status: 404 } });
        await oldDetail;

        expect(listGroups()).toEqual(cached([rejoined]));
        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
    });

    test('reconciles an old list with a newer group edit while retaining other groups', async () => {
        let resolveList: ((data: ApiGroupsResponse) => void) | undefined;
        const otherGroup = { ...group, id: 'other-group' } satisfies WireGroup;
        const updated = { ...group, name: 'Updated group' } satisfies WireGroup;
        readList
            .mockImplementationOnce(
                () =>
                    new Promise(resolve => {
                        resolveList = resolve;
                    }),
            )
            .mockResolvedValueOnce({
                items: [{ ...group, name: 'Old name' }, otherGroup],
                nextCursor: null,
            });
        updateWrite.mockResolvedValue(updated);
        seedList([group]);
        seedDetail(group);

        const oldList = refetchList();
        await write.update({ groupId: group.id, groupName: updated.name });
        resolveList?.({ items: [{ ...group, name: 'Old name' }, otherGroup], nextCursor: null });
        await oldList;

        expect(detailOf(group.id)).toEqual(toTestGroup(updated));
        expect(listGroups()).toEqual(cached([updated, otherGroup]));
    });

    test('keeps an edited group while an old list request is pending', async () => {
        const otherGroup = { ...group, id: 'group-2' } satisfies WireGroup;
        const updated = { ...group, name: 'Canonical update' } satisfies WireGroup;
        readList
            .mockImplementationOnce(() => new Promise(() => undefined))
            .mockResolvedValueOnce({
                items: [{ ...group, name: 'Outdated list copy' }, otherGroup],
                nextCursor: null,
            });
        updateWrite.mockResolvedValue(updated);
        seedList([group, otherGroup]);

        const staleList = refetchList();
        await vi.waitFor(() => {
            expect(readList).toHaveBeenCalledOnce();
        });
        await Promise.all([
            staleList,
            write.update({ groupId: group.id, groupName: updated.name }),
        ]);

        expect(readList).toHaveBeenCalledTimes(2);
        expect(listGroups()).toEqual(cached([updated, otherGroup]));
    });

    test('keeps an uploaded cover while an old list request is pending', async () => {
        const otherGroup = { ...group, id: 'group-2' } satisfies WireGroup;
        const updated = {
            ...group,
            coverUrl: 'https://cdn.example.com/new.webp',
        } satisfies WireGroup;
        readList
            .mockImplementationOnce(() => new Promise(() => undefined))
            .mockResolvedValueOnce({ items: [group, otherGroup], nextCursor: null });
        coverWrite.mockResolvedValue(updated);
        seedList([group, otherGroup]);

        const staleList = refetchList();
        await vi.waitFor(() => {
            expect(readList).toHaveBeenCalledOnce();
        });
        await Promise.all([staleList, write.cover({ groupId: group.id, file: coverFile() })]);

        expect(readList).toHaveBeenCalledTimes(2);
        expect(listGroups()).toEqual(cached([updated, otherGroup]));
    });

    test('keeps a successful edit over an older in-flight group detail read', async () => {
        let resolveDetail: ((value: WireGroup) => void) | undefined;
        readGroup.mockImplementationOnce(
            () =>
                new Promise(resolve => {
                    resolveDetail = resolve;
                }),
        );
        const updated = { ...group, name: 'Edited' } satisfies WireGroup;
        updateWrite.mockResolvedValue(updated);
        readList.mockResolvedValue({ items: [updated], nextCursor: null });
        seedList([group]);
        seedDetail(group);

        const oldDetail = readDetail(group.id);
        await vi.waitFor(() => {
            expect(resolveDetail).toBeDefined();
        });
        await write.update({ groupId: group.id, groupName: updated.name });
        resolveDetail?.({ ...group, name: 'Old' });
        await oldDetail;

        expect(listGroups()).toEqual(cached([updated]));
        expect(detailOf(group.id)).toEqual(toTestGroup(updated));
    });

    test('keeps a successful cover upload over an older in-flight group detail read', async () => {
        let resolveDetail: ((value: WireGroup) => void) | undefined;
        readGroup.mockImplementationOnce(
            () =>
                new Promise(resolve => {
                    resolveDetail = resolve;
                }),
        );
        const uploaded = {
            ...group,
            coverUrl: 'https://cdn.example.com/new.webp',
        } satisfies WireGroup;
        coverWrite.mockResolvedValue(uploaded);
        readList.mockResolvedValue({ items: [uploaded], nextCursor: null });
        seedList([group]);
        seedDetail(group);

        const oldDetail = readDetail(group.id);
        await vi.waitFor(() => {
            expect(resolveDetail).toBeDefined();
        });
        await write.cover({ groupId: group.id, file: coverFile() });
        resolveDetail?.(group);
        await oldDetail;

        expect(listGroups()).toEqual(cached([uploaded]));
        expect(detailOf(group.id)).toEqual(toTestGroup(uploaded));
    });

    test('ignores a late detail 404 after a successful group edit', async () => {
        let rejectDetail: ((error: unknown) => void) | undefined;
        readGroup.mockImplementationOnce(
            () =>
                new Promise((_resolve, reject) => {
                    rejectDetail = reject;
                }),
        );
        const updated = { ...group, name: 'Edited' } satisfies WireGroup;
        updateWrite.mockResolvedValue(updated);
        readList.mockResolvedValue({ items: [updated], nextCursor: null });
        seedList([group]);
        seedDetail(group);

        const oldDetail = readDetail(group.id);
        await vi.waitFor(() => {
            expect(rejectDetail).toBeDefined();
        });
        await write.update({ groupId: group.id, groupName: updated.name });
        rejectDetail?.({ response: { status: 404 } });
        await oldDetail;

        expect(listGroups()).toEqual(cached([updated]));
        expect(detailOf(group.id)).toEqual(toTestGroup(updated));
    });

    test('a joined group is listed once and becomes its detail', async () => {
        const alreadyListed = { ...group, name: 'Old name' } satisfies WireGroup;
        const joined = { ...group, role: 'MEMBER', name: 'Current name' } satisfies WireGroup;
        seedList([alreadyListed, alreadyListed]);
        joinWrite.mockResolvedValue(joined);
        readList.mockResolvedValue({ items: [joined], nextCursor: null });

        const result = await write.join(group.inviteToken);

        expect(joinWrite).toHaveBeenCalledWith(group.inviteToken);
        expect(result).toEqual(toTestGroup(joined));
        expect(listGroups()).toEqual(cached([joined]));
        expect(detailOf(group.id)).toEqual(toTestGroup(joined));
    });

    test('a create answered after the session ended writes nothing', async () => {
        let resolveCreate: ((value: WireGroup) => void) | undefined;
        createWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveCreate = resolve;
                }),
        );

        const request = write.create({ groupName: group.name });
        await vi.waitFor(() => {
            expect(resolveCreate).toBeDefined();
        });
        invalidateAuthSession();
        resolveCreate?.(group);
        const result = await request;

        expect(result).toEqual(toTestGroup(group));
        expect(listGroups()).toEqual([]);
        expect(detailOf(group.id)).toBeUndefined();
        expect(activityOf(group.id)).toBeUndefined();
    });

    test('a join or an update answered after the session ended writes nothing', async () => {
        let resolveJoin: ((value: WireGroup) => void) | undefined;
        let resolveUpdate: ((value: WireGroup) => void) | undefined;
        joinWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveJoin = resolve;
                }),
        );
        updateWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveUpdate = resolve;
                }),
        );

        const join = write.join(group.inviteToken);
        const update = write.update({ groupId: group.id, groupName: 'Renamed' });
        await vi.waitFor(() => {
            expect(resolveJoin).toBeDefined();
            expect(resolveUpdate).toBeDefined();
        });
        invalidateAuthSession();
        resolveJoin?.(group);
        resolveUpdate?.({ ...group, name: 'Renamed' });
        await Promise.all([join, update]);

        expect(listGroups()).toEqual([]);
        expect(detailOf(group.id)).toBeUndefined();
        expect(readList).not.toHaveBeenCalled();
    });

    test('a removed group loses its detail and refetches every affected resource', async () => {
        const other = { ...group, id: 'group-2' } satisfies WireGroup;
        seedList([group, other]);
        seedDetail(group);
        seedDetail(other);
        readList.mockResolvedValue({ items: [other], nextCursor: null });

        await write.remove(group.id);

        expect(removeWrite).toHaveBeenCalledWith(group.id);
        expect(detailOf(group.id)).toBeUndefined();
        expect(detailOf(other.id)).toEqual(toTestGroup(other));
        expect(readList).toHaveBeenCalledOnce();
        expect(listGroups()).toEqual(cached([other]));
        expect(isKnownUsersInvalidated()).toBe(true);
        expect(userCache.isDashboardInvalidated()).toBe(true);
        expect(effects.onGroupGone).toHaveBeenCalledWith(group.id, userCache.client);
    });

    test('a failed removal keeps the group and runs no effect', async () => {
        seedDetail(group);
        removeWrite.mockRejectedValue({ response: { status: 403 } });

        await expect(write.remove(group.id)).rejects.toMatchObject({ status: 403 });
        expect(detailOf(group.id)).toEqual(toTestGroup(group));
        expect(effects.onGroupGone).not.toHaveBeenCalled();
    });

    test('a removal answered after the session ended runs no effect', async () => {
        let resolveRemove: (() => void) | undefined;
        removeWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveRemove = resolve;
                }),
        );
        seedDetail(group);

        const request = write.remove(group.id);
        await vi.waitFor(() => {
            expect(resolveRemove).toBeDefined();
        });
        invalidateAuthSession();
        resolveRemove?.();
        await request;

        expect(detailOf(group.id)).toEqual(toTestGroup(group));
        expect(effects.onGroupGone).not.toHaveBeenCalled();
        expect(userCache.isDashboardInvalidated()).toBe(false);
    });

    test('a leave answered after the session ended keeps the group and runs no effect', async () => {
        let resolveLeave: (() => void) | undefined;
        leaveWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveLeave = resolve;
                }),
        );
        seedList([group]);
        seedDetail(group);

        const request = write.leave({ groupId: group.id });
        await vi.waitFor(() => {
            expect(resolveLeave).toBeDefined();
        });
        invalidateAuthSession();
        resolveLeave?.();
        await request;

        expect(detailOf(group.id)).toEqual(toTestGroup(group));
        expect(listGroups()).toEqual(cached([group]));
        expect(readList).not.toHaveBeenCalled();
        expect(effects.onGroupGone).not.toHaveBeenCalled();
        expect(isKnownUsersInvalidated()).toBe(false);
        expect(userCache.isDashboardInvalidated()).toBe(false);
    });

    test('a kick answered after the session ended reads nothing and runs no effect', async () => {
        let resolveKick: (() => void) | undefined;
        kickWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveKick = resolve;
                }),
        );
        seedDetail(group);

        const request = write.kick({ groupId: group.id, userId: 'user-2' });
        await vi.waitFor(() => {
            expect(resolveKick).toBeDefined();
        });
        invalidateAuthSession();
        resolveKick?.();
        await request;

        expect(readGroup).not.toHaveBeenCalled();
        expect(detailOf(group.id)).toEqual(toTestGroup(group));
        expect(effects.onMembersChanged).not.toHaveBeenCalled();
        expect(isKnownUsersInvalidated()).toBe(false);
        expect(userCache.isDashboardInvalidated()).toBe(false);
    });

    test('a cover upload answered after the session ended writes nothing', async () => {
        let resolveCover: ((value: WireGroup) => void) | undefined;
        coverWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveCover = resolve;
                }),
        );
        seedList([group]);
        seedDetail(group);

        const request = write.cover({ groupId: group.id, file: coverFile() });
        await vi.waitFor(() => {
            expect(resolveCover).toBeDefined();
        });
        invalidateAuthSession();
        resolveCover?.({ ...group, coverUrl: 'https://cdn.example.com/new.webp' });
        await request;

        expect(detailOf(group.id)).toEqual(toTestGroup(group));
        expect(listGroups()).toEqual(cached([group]));
        expect(readList).not.toHaveBeenCalled();
    });

    // The user client is dropped (`clearUserData`) without a session version change: defence in
    // depth, since #641 a refresh switch also moves the version.
    test.each([
        ['leave', () => write.leave({ groupId: group.id })],
        ['kick', () => write.kick({ groupId: group.id, userId: 'user-2' })],
        ['removal', () => write.remove(group.id)],
    ])(
        'a %s answered after its user client was dropped reads nothing and runs no effect',
        async (_name, send) => {
            const gate: { open?: () => void } = {};
            const held = () =>
                new Promise<void>(resolve => {
                    gate.open = resolve;
                });
            leaveWrite.mockImplementation(held);
            kickWrite.mockImplementation(held);
            removeWrite.mockImplementation(held);
            const sessionVersion = getAuthSessionVersion();

            const request = send();
            await vi.waitFor(() => {
                expect(gate.open).toBeDefined();
            });
            cachesByUser.forEach((entry, userId) => {
                if (entry.client === userCache.client) {
                    void clearUserData(userId, () => undefined);
                }
            });
            expect(getAuthSessionVersion()).toBe(sessionVersion);
            gate.open?.();
            await request;

            expect(readGroup).not.toHaveBeenCalled();
            expect(readList).not.toHaveBeenCalled();
            expect(effects.onGroupGone).not.toHaveBeenCalled();
            expect(effects.onMembersChanged).not.toHaveBeenCalled();
        },
    );

    test('keeps a newer successful rejoin when an older leave response arrives late', async () => {
        let resolveLeave: (() => void) | undefined;
        leaveWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveLeave = resolve;
                }),
        );
        const rejoined = { ...group, role: 'MEMBER', name: 'Rejoined group' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        seedDetail(group);
        readList.mockResolvedValue({ items: [rejoined], nextCursor: null });

        const leaveRequest = write.leave({ groupId: group.id });
        await vi.waitFor(() => {
            expect(resolveLeave).toBeDefined();
        });
        await write.join(group.inviteToken);
        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
        resolveLeave?.();
        await leaveRequest;

        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
        expect(listGroups()).toEqual(cached([rejoined]));
        expect(effects.onGroupGone).not.toHaveBeenCalled();
    });

    // A group page showing `shown`: its detail and its activity observed, both settled.
    const mountGroupPage = async (shown: WireGroup): Promise<() => void> => {
        const detail = new QueryObserver(userCache.client, groupDetailQueryOptions(shown.id));
        const activity = new InfiniteQueryObserver(
            userCache.client,
            groupActivityQueryOptions(shown.id, userCache.client),
        );
        const stopDetail = detail.subscribe(() => undefined);
        const stopActivity = activity.subscribe(() => undefined);

        await vi.waitFor(() => {
            expect(userCache.client.isFetching()).toBe(0);
        });
        return () => {
            stopActivity();
            stopDetail();
        };
    };

    test('#879 a rejoin while the page of a left group is mounted keeps the joined group after it unmounts', async () => {
        const rejoined = { ...group, role: 'MEMBER', name: 'Rejoined group' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        seedDetail(group);
        const unmount = await mountGroupPage(group);

        readList.mockResolvedValue({ items: [], nextCursor: null });
        await write.leave({ groupId: group.id });
        readList.mockResolvedValue({ items: [rejoined], nextCursor: null });
        await write.join(group.inviteToken);
        unmount();

        expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
        expect(activityOf(group.id)).toBeDefined();
    });

    test.each([
        ['an update', () => write.update({ groupId: group.id, groupName: 'Renamed' })],
        ['a cover upload', () => write.cover({ groupId: group.id, file: coverFile() })],
    ])(
        '#879 %s answered after a leave keeps nothing of the left group once its page unmounts',
        async (_name, send) => {
            let answerWrite: (() => void) | undefined;
            const held = () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve({ ...group, name: 'Renamed' });
                    };
                });
            updateWrite.mockImplementation(held);
            coverWrite.mockImplementation(held);
            seedDetail(group);
            const unmount = await mountGroupPage(group);

            const late = send();
            await vi.waitFor(() => {
                expect(answerWrite).toBeDefined();
            });
            readList.mockResolvedValue({ items: [], nextCursor: null });
            await write.leave({ groupId: group.id });
            answerWrite?.();
            await late;

            expect(detailOf(group.id)).toEqual(toTestGroup(group));
            unmount();
            expect(detailOf(group.id)).toBeUndefined();
            expect(activityOf(group.id)).toBeUndefined();
        },
    );

    test.each([
        ['an update', () => write.update({ groupId: group.id, groupName: 'Renamed' })],
        ['a cover upload', () => write.cover({ groupId: group.id, file: coverFile() })],
    ])(
        '#879 %s answered after a leave and after the page unmounted writes nothing back',
        async (_name, send) => {
            let answerWrite: (() => void) | undefined;
            const held = () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve({ ...group, name: 'Renamed' });
                    };
                });
            updateWrite.mockImplementation(held);
            coverWrite.mockImplementation(held);
            seedDetail(group);
            const unmount = await mountGroupPage(group);

            const late = send();
            await vi.waitFor(() => {
                expect(answerWrite).toBeDefined();
            });
            readList.mockResolvedValue({ items: [], nextCursor: null });
            await write.leave({ groupId: group.id });
            unmount();
            expect(detailOf(group.id)).toBeUndefined();
            answerWrite?.();
            await late;
            await vi.waitFor(() => {
                expect(userCache.client.isFetching()).toBe(0);
            });

            expect(detailOf(group.id)).toBeUndefined();
            expect(activityOf(group.id)).toBeUndefined();
            expect(listGroups()).toEqual(cached([]));
        },
    );

    test('#879 an update sent after a rejoin of a left group is written', async () => {
        const rejoined = { ...group, role: 'MEMBER' } satisfies WireGroup;
        const renamed = { ...rejoined, name: 'Renamed' } satisfies WireGroup;
        joinWrite.mockResolvedValue(rejoined);
        updateWrite.mockResolvedValue(renamed);
        readList.mockResolvedValue({ items: [], nextCursor: null });
        await write.leave({ groupId: group.id });
        readList.mockResolvedValue({ items: [renamed], nextCursor: null });

        await write.join(group.inviteToken);
        await write.update({ groupId: group.id, groupName: 'Renamed' });

        expect(detailOf(group.id)).toEqual(toTestGroup(renamed));
        expect(listGroups()).toEqual(cached([renamed]));
    });

    test.each([
        ['an update', () => write.update({ groupId: group.id, groupName: 'Renamed' })],
        ['a cover upload', () => write.cover({ groupId: group.id, file: coverFile() })],
    ])(
        '#887 %s answered after a removal keeps nothing of the removed group once its page unmounts',
        async (_name, send) => {
            let answerWrite: (() => void) | undefined;
            const held = () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve({ ...group, name: 'Renamed' });
                    };
                });
            updateWrite.mockImplementation(held);
            coverWrite.mockImplementation(held);
            seedDetail(group);
            const unmount = await mountGroupPage(group);

            const late = send();
            await vi.waitFor(() => {
                expect(answerWrite).toBeDefined();
            });
            readList.mockResolvedValue({ items: [], nextCursor: null });
            await write.remove(group.id);
            answerWrite?.();
            await late;
            await vi.waitFor(() => {
                expect(userCache.client.isFetching()).toBe(0);
            });

            expect(detailOf(group.id)).toEqual(toTestGroup(group));
            expect(listGroups()).toEqual(cached([]));
            unmount();
            expect(detailOf(group.id)).toBeUndefined();
            expect(activityOf(group.id)).toBeUndefined();
        },
    );

    test.each([
        ['an update', () => write.update({ groupId: group.id, groupName: 'Renamed' })],
        ['a cover upload', () => write.cover({ groupId: group.id, file: coverFile() })],
    ])(
        '#887 %s answered after a removal and after the page unmounted writes nothing back',
        async (_name, send) => {
            let answerWrite: (() => void) | undefined;
            const held = () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve({ ...group, name: 'Renamed' });
                    };
                });
            updateWrite.mockImplementation(held);
            coverWrite.mockImplementation(held);
            seedDetail(group);
            const unmount = await mountGroupPage(group);

            const late = send();
            await vi.waitFor(() => {
                expect(answerWrite).toBeDefined();
            });
            readList.mockResolvedValue({ items: [], nextCursor: null });
            await write.remove(group.id);
            unmount();
            expect(detailOf(group.id)).toBeUndefined();
            answerWrite?.();
            await late;
            await vi.waitFor(() => {
                expect(userCache.client.isFetching()).toBe(0);
            });

            expect(detailOf(group.id)).toBeUndefined();
            expect(activityOf(group.id)).toBeUndefined();
            expect(listGroups()).toEqual(cached([]));
        },
    );

    test.each([
        ['an update', () => write.update({ groupId: group.id, groupName: 'Renamed' })],
        ['a cover upload', () => write.cover({ groupId: group.id, file: coverFile() })],
    ])(
        '#888 %s sent before a leave and a rejoin and answered after them keeps the joined group',
        async (_name, send) => {
            let answerWrite: (() => void) | undefined;
            const held = () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve({ ...group, name: 'Renamed' });
                    };
                });
            updateWrite.mockImplementation(held);
            coverWrite.mockImplementation(held);
            const rejoined = { ...group, role: 'MEMBER', name: 'Rejoined' } satisfies WireGroup;
            joinWrite.mockResolvedValue(rejoined);
            seedDetail(group);

            const late = send();
            await vi.waitFor(() => {
                expect(answerWrite).toBeDefined();
            });
            readList.mockResolvedValue({ items: [], nextCursor: null });
            await write.leave({ groupId: group.id });
            readList.mockResolvedValue({ items: [rejoined], nextCursor: null });
            await write.join(group.inviteToken);
            answerWrite?.();
            await late;
            await vi.waitFor(() => {
                expect(userCache.client.isFetching()).toBe(0);
            });

            expect(detailOf(group.id)).toEqual(toTestGroup(rejoined));
            expect(listGroups()).toEqual(cached([rejoined]));
        },
    );

    test('#887 an update answered after a failed removal is still written', async () => {
        const renamed = { ...group, name: 'Renamed' } satisfies WireGroup;
        let answerWrite: (() => void) | undefined;
        updateWrite.mockImplementation(
            () =>
                new Promise<WireGroup>(resolve => {
                    answerWrite = () => {
                        resolve(renamed);
                    };
                }),
        );
        removeWrite.mockRejectedValue({ response: { status: 403 } });
        // An older read: the written group is kept whatever the reload read.
        readList.mockResolvedValue({ items: [group], nextCursor: null });
        seedDetail(group);

        const late = write.update({ groupId: group.id, groupName: 'Renamed' });
        await vi.waitFor(() => {
            expect(answerWrite).toBeDefined();
        });
        await expect(write.remove(group.id)).rejects.toMatchObject({ status: 403 });
        answerWrite?.();
        await late;

        expect(detailOf(group.id)).toEqual(toTestGroup(renamed));
        expect(listGroups()).toEqual(cached([renamed]));
    });

    test('#887 a removal during the list reload of an update does not put the group back', async () => {
        const renamed = { ...group, name: 'Renamed' } satisfies WireGroup;
        let answerList: (() => void) | undefined;
        updateWrite.mockResolvedValue(renamed);
        readList.mockImplementation(
            () =>
                new Promise(resolve => {
                    answerList = () => {
                        resolve({ items: [renamed], nextCursor: null });
                    };
                }),
        );
        seedList([group]);
        seedDetail(group);

        const late = write.update({ groupId: group.id, groupName: 'Renamed' });
        await vi.waitFor(() => {
            expect(answerList).toBeDefined();
        });
        const heldList = answerList;
        readList.mockResolvedValue({ items: [], nextCursor: null });
        // Every list written once the removal succeeded: none may show the group again.
        let isRemoved = false;
        const shown: unknown[] = [];
        const unsubscribe = userCache.client.getQueryCache().subscribe(event => {
            if (
                isRemoved &&
                event.type === 'updated' &&
                event.action.type === 'success' &&
                event.query.queryHash === hashKey(groupsKeys.list())
            ) {
                shown.push(listGroups());
            }
        });
        removeWrite.mockImplementation(() => {
            isRemoved = true;
            return Promise.resolve();
        });
        await write.remove(group.id);
        heldList?.();
        await late;
        await vi.waitFor(() => {
            expect(userCache.client.isFetching()).toBe(0);
        });
        unsubscribe();

        expect(shown).not.toHaveLength(0);
        expect(shown).not.toContainEqual(expect.arrayContaining(cached([renamed])));
        expect(listGroups()).toEqual(cached([]));
    });

    test('#892 GRP-011 a leave during the list reload of a join does not put the group back', async () => {
        const joined = { ...group, role: 'MEMBER', name: 'Joined group' } satisfies WireGroup;
        let answerList: (() => void) | undefined;
        joinWrite.mockResolvedValue(joined);
        readList.mockImplementation(
            () =>
                new Promise(resolve => {
                    answerList = () => {
                        resolve({ items: [joined], nextCursor: null });
                    };
                }),
        );
        seedList([]);

        const late = write.join(group.inviteToken);
        await vi.waitFor(() => {
            expect(answerList).toBeDefined();
        });
        const heldList = answerList;
        readList.mockResolvedValue({ items: [], nextCursor: null });
        // Every list written once the leave succeeded: none may show the group again.
        let isLeft = false;
        const shown: unknown[] = [];
        const unsubscribe = userCache.client.getQueryCache().subscribe(event => {
            if (
                isLeft &&
                event.type === 'updated' &&
                event.action.type === 'success' &&
                event.query.queryHash === hashKey(groupsKeys.list())
            ) {
                shown.push(listGroups());
            }
        });
        leaveWrite.mockImplementation(() => {
            isLeft = true;
            return Promise.resolve();
        });
        await write.leave({ groupId: group.id });
        heldList?.();
        await late;
        await vi.waitFor(() => {
            expect(userCache.client.isFetching()).toBe(0);
        });
        unsubscribe();

        expect(shown).not.toHaveLength(0);
        expect(shown).not.toContainEqual(expect.arrayContaining(cached([joined])));
        expect(listGroups()).toEqual(cached([]));
        expect(effects.onGroupGone).toHaveBeenCalledWith(group.id, userCache.client);
    });

    test('forgets group A after unrelated group B joins while leave A is pending', async () => {
        let resolveLeave: (() => void) | undefined;
        leaveWrite.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveLeave = resolve;
                }),
        );
        const otherGroup = { ...group, id: 'group-2', name: 'Other group' } satisfies WireGroup;
        joinWrite.mockResolvedValue(otherGroup);
        seedDetail(group);
        readList.mockResolvedValue({ items: [otherGroup], nextCursor: null });

        const leaveRequest = write.leave({ groupId: group.id });
        await vi.waitFor(() => {
            expect(resolveLeave).toBeDefined();
        });
        await write.join(otherGroup.inviteToken);
        resolveLeave?.();
        await leaveRequest;

        expect(detailOf(group.id)).toBeUndefined();
        expect(detailOf(otherGroup.id)).toEqual(toTestGroup(otherGroup));
        expect(effects.onGroupGone).toHaveBeenCalledWith(group.id, userCache.client);
    });

    test('a leave sends the new owner only when there is one', async () => {
        readList.mockResolvedValue({ items: [], nextCursor: null });

        await write.leave({ groupId: group.id, newOwnerId: 'user-2' });
        await write.leave({ groupId: group.id });

        expect(leaveWrite).toHaveBeenNthCalledWith(1, group.id, { newOwnerId: 'user-2' });
        expect(leaveWrite).toHaveBeenNthCalledWith(2, group.id, {});
    });

    test.each([
        ['leave', () => write.leave({ groupId: 'a/b' })],
        ['kick group', () => write.kick({ groupId: 'a/b', userId: 'user-1' })],
        ['kick member', () => write.kick({ groupId: group.id, userId: 'a/b' })],
        ['remove', () => write.remove('a/b')],
        ['join', () => write.join('../g/members/u/kick')],
    ])('a %s with a "/" in a path parameter is refused without a request', async (_name, send) => {
        await expect(send()).rejects.toBeInstanceOf(InvalidPathSegmentError);
        for (const fn of [leaveWrite, kickWrite, removeWrite, joinWrite]) {
            expect(fn).not.toHaveBeenCalled();
        }
    });

    test('a kicked member reads the group again and refreshes what shows its members', async () => {
        seedDetail(group);
        const afterKick = { ...group, updatedAt: 3 } satisfies WireGroup;
        readGroup.mockResolvedValue(afterKick);

        const result = await write.kick({ groupId: group.id, userId: 'user-2' });

        expect(result).toBeUndefined();
        expect(kickWrite).toHaveBeenCalledWith(group.id, 'user-2');
        expect(readGroup).toHaveBeenCalledWith(group.id);
        expect(detailOf(group.id)).toEqual(toTestGroup(afterKick));
        // #669: the list reloads for the group's card (the detail read writes no other cache).
        expect(readList).toHaveBeenCalledOnce();
        expect(isKnownUsersInvalidated()).toBe(true);
        expect(userCache.isDashboardInvalidated()).toBe(true);
        expect(effects.onMembersChanged).toHaveBeenCalledWith(group.id, userCache.client);
    });
    test('GRP-063 an add sends the picked ids in one request, then reads the group again', async () => {
        seedDetail(group);
        const member = { ...creator, id: 'user-2', displayName: 'Sam', firstName: 'Sam' };
        const afterAdd = {
            ...group,
            members: [...group.members, { user: member, balancesByCurrency: {} }],
            updatedAt: 3,
        } satisfies WireGroup;
        addMembersWrite.mockResolvedValue(afterAdd);
        readGroup.mockResolvedValue(afterAdd);

        const result = await write.addMembers({ groupId: group.id, userIds: ['user-2', 'user-3'] });

        expect(result).toBeUndefined();
        expect(addMembersWrite).toHaveBeenCalledOnce();
        expect(addMembersWrite).toHaveBeenCalledWith(group.id, { userIds: ['user-2', 'user-3'] });
        // The canonical group is read again, not taken from the answer.
        expect(readGroup).toHaveBeenCalledWith(group.id);
        expect(detailOf(group.id)).toEqual(toTestGroup(afterAdd));
        expect(readList).toHaveBeenCalledOnce();
        expect(userCache.isDashboardInvalidated()).toBe(true);
        expect(effects.onMembersChanged).toHaveBeenCalledWith(group.id, userCache.client);
        // Membership never creates a known-user relation (GRP-035): the friends are not reloaded.
        expect(isKnownUsersInvalidated()).toBe(false);
    });

    test('GRP-063 a refused add: not connected reloads the friends, already a member reads the group', async () => {
        const refuse = (code: string, status: number) =>
            server.use(
                http.post('*/groups/:groupId/members', () =>
                    HttpResponse.json({ code, details: { userIds: ['user-9'] } }, { status }),
                ),
            );
        const settle = () => new Promise(resolve => setTimeout(resolve, 0));

        refuse('GROUP.USER_NOT_CONNECTED', 400);
        await expect(
            write.addMembers({ groupId: group.id, userIds: ['user-9'] }),
        ).rejects.toThrow();
        await vi.waitFor(() => {
            expect(isKnownUsersInvalidated()).toBe(true);
        });
        expect(readGroup).not.toHaveBeenCalled();

        userCache.client.setQueryData(usersKeys.known(), []);
        readGroup.mockResolvedValue(group);
        refuse('GROUP.ALREADY_MEMBER', 400);
        await expect(
            write.addMembers({ groupId: group.id, userIds: ['user-9'] }),
        ).rejects.toThrow();
        await vi.waitFor(() => {
            expect(readGroup).toHaveBeenCalledWith(group.id);
        });
        await settle();
        expect(isKnownUsersInvalidated()).toBe(false);
        expect(effects.onMembersChanged).not.toHaveBeenCalled();
    });

    test('GRP-063 an add answered after the session ended reads nothing and runs no effect', async () => {
        let answerAdd: (value: WireGroup) => void = () => undefined;
        addMembersWrite.mockImplementation(
            () =>
                new Promise<WireGroup>(resolve => {
                    answerAdd = resolve;
                }),
        );

        const pending = write.addMembers({ groupId: group.id, userIds: ['user-2'] });

        await vi.waitFor(() => {
            expect(addMembersWrite).toHaveBeenCalledOnce();
        });
        invalidateAuthSession();
        answerAdd(group);
        await pending;

        expect(readGroup).not.toHaveBeenCalled();
        expect(effects.onMembersChanged).not.toHaveBeenCalled();
    });
});
