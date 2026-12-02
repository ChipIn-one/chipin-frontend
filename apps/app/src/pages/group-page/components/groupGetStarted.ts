import type { Group, GroupUser } from 'entities/groups';

/**
 * #1180 (board f): the member the "joined" banner names: the most recently joined other member.
 * The group carries no join time, so it is the last other member in list order; `null` while the
 * user is alone.
 */
const joinedMemberOf = (group: Group, selfId: string | undefined): GroupUser | null => {
    const others = group.members.filter(member => member.user.id !== selfId);

    const last = others[others.length - 1];

    return last ? last.user : null;
};

export { joinedMemberOf };
