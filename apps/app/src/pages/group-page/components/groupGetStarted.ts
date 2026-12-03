import type { Group, GroupUser } from 'entities/groups';

/**
 * #1180 (board f): the member the "joined" banner names: the most recently joined member other
 * than the user and the creator. Only the creator (the one who invited) sees who joined: for an
 * invitee or any other member the group did not "gain" someone, so `null` (no banner, no joined
 * line). The group carries no join time, so it is the last such member in list order; `null`
 * while nobody joined.
 */
const joinedMemberOf = (group: Group, selfId: string | undefined): GroupUser | null => {
    const isCreator =
        group.role === 'OWNER' || (selfId !== undefined && group.creator.id === selfId);

    if (!isCreator) {
        return null;
    }

    const joined = group.members.filter(
        member => member.user.id !== selfId && member.user.id !== group.creator.id,
    );
    const last = joined[joined.length - 1];

    return last ? last.user : null;
};

/**
 * #1180 board g: the one other member who now sees the first expense, named in the Done sheet;
 * `null` with more than one other member (the generic body).
 */
const onlyOtherMemberOf = (group: Group, selfId: string | undefined): GroupUser | null => {
    const others = group.members.filter(member => member.user.id !== selfId);
    const [only] = others;

    return others.length === 1 && only ? only.user : null;
};

export { joinedMemberOf, onlyOtherMemberOf };
