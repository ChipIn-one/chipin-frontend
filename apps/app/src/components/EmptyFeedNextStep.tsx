import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import type { KnownUser } from 'entities/users';
import { hasGroupExpenseTarget } from 'helpers/expenseTargets';
import { useGroupInvite } from 'hooks/pwaHooks';
import { useGroupsList } from 'hooks/useGroupsList';
import { useKnownUsers } from 'hooks/useKnownUsers';

import { Button } from 'basics/buttons';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { useEmptyStateAddExpenseAction } from 'components/EmptyStateAddExpenseButton';
import { InviteSheet } from 'components/invite';

/**
 * The next step of an empty feed (DSH-032), from the data Home already holds: `group` with a group
 * of two or more members, else `friend` with a known user, else `waiting` while every group has
 * only the user (the most recently created one is invited to), else `none` (the welcome of DSH-008
 * on Home, or data not loaded yet: the plain No activity state).
 */
type EmptyFeedStep =
    | { kind: 'none' }
    | { kind: 'group' }
    | { kind: 'friend' }
    | { kind: 'waiting'; group: Group; isOnlyGroup: boolean };

const getEmptyFeedStep = (
    groups: readonly Group[] | undefined,
    friends: readonly KnownUser[] | undefined,
): EmptyFeedStep => {
    const shownGroups = groups ?? [];

    // An expense or a settlement exists (the condition of the balance card, DSH-012): no next step.
    if (
        shownGroups.some(group => group.lastUsedCurrency !== null) ||
        (friends ?? []).some(friend => friend.lastUsedCurrency !== null)
    ) {
        return { kind: 'none' };
    }

    if (hasGroupExpenseTarget(shownGroups)) {
        return { kind: 'group' };
    }

    if ((friends?.length ?? 0) > 0) {
        return { kind: 'friend' };
    }

    const newest = shownGroups.reduce<Group | undefined>(
        (latest, group) =>
            latest === undefined || group.createdAt > latest.createdAt ? group : latest,
        undefined,
    );

    if (newest === undefined) {
        return { kind: 'none' };
    }

    return { kind: 'waiting', group: newest, isOnlyGroup: shownGroups.length === 1 };
};

/** The InviteSheet "Invite to {group}" of DSH-025 for the waiting group. */
const WaitingGroupInviteSheet = ({
    group,
    open,
    onOpenChange,
}: {
    group: Group;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const { t } = useTranslation(['group']);
    const invite = useGroupInvite(group);

    return (
        <InviteSheet
            invite={invite}
            title={t('group:inviteSheet.title', { groupName: group.name })}
            open={open}
            onOpenChange={onOpenChange}
        />
    );
};

interface Props {
    /** `home`: the feed card (DSH-032); `activity`: the full-screen Activity state (EXP-065). */
    surface: 'home' | 'activity';
    /** Home: the groups section already shows the No groups picture (one per screen, DSH-022). */
    isArtHidden?: boolean;
    /** Home: the card's heading level, under the page's own headings (default h3). */
    headingLevel?: 'h2' | 'h3';
}

/**
 * The empty unfiltered feed (EXP-065, DSH-032): one next step by account state. `group` and
 * `friend` repeat the shell's Add expense as secondary (the FAB or the title-row action stays the
 * primary); `waiting` has no Add expense target, so its one action is the primary Invite people.
 */
const EmptyFeedNextStep = ({ surface, isArtHidden = false, headingLevel }: Props) => {
    const { t } = useTranslation(['common', 'group']);
    const { groups } = useGroupsList();
    const { friends } = useKnownUsers();
    const addExpenseAction = useEmptyStateAddExpenseAction();
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const step = getEmptyFeedStep(groups, friends);

    if (step.kind === 'none') {
        return (
            <EmptyStatePreset
                name="noActivity"
                size={surface === 'activity' ? 'hero' : isArtHidden ? 'textOnly' : 'spot'}
                action={addExpenseAction}
            />
        );
    }

    const size = surface === 'activity' ? 'hero' : isArtHidden ? 'textOnly' : 'card';

    if (step.kind !== 'waiting') {
        return (
            <EmptyStatePreset
                name="noActivity"
                size={size}
                next={{ kind: step.kind }}
                titleAs={headingLevel}
                action={addExpenseAction}
            />
        );
    }

    return (
        <>
            <EmptyStatePreset
                name="noActivity"
                size={size}
                next={{ kind: 'waiting', groupName: step.isOnlyGroup ? step.group.name : null }}
                titleAs={headingLevel}
                action={
                    <Button
                        variant="primary"
                        leadingIcon={<UserPlusIcon aria-hidden="true" />}
                        onClick={() => setIsInviteOpen(true)}
                    >
                        {t('common:buttons.invitePeople')}
                    </Button>
                }
            />
            <WaitingGroupInviteSheet
                group={step.group}
                open={isInviteOpen}
                onOpenChange={setIsInviteOpen}
            />
        </>
    );
};

export { EmptyFeedNextStep, type EmptyFeedStep, getEmptyFeedStep };
