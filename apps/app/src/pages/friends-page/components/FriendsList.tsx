import { Flex } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { FriendCurrencyGroup, KnownUser } from 'entities/users';

import { ListSections } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { FriendsPageSkeleton } from 'components/skeletons';

import { CurrencyGroupCard } from './CurrencyGroupCard';
import { FriendInviteEmptyState } from './FriendInviteEmptyState';
import { FriendsDesktopSections } from './FriendsDesktopSections';
import { SettledUpCard } from './SettledUpCard';

interface Props {
    currencyGroups: readonly FriendCurrencyGroup[];
    isEmpty: boolean;
    /** The first load failed with nothing cached. */
    isError: boolean;
    isLoading: boolean;
    /** The first load waits for the network with nothing cached. */
    isOffline: boolean;
    onRetry: () => void;
    settledFriends: readonly KnownUser[];
    /** USR-014 from `lg`: "With balances" and the folded "Settled up" in place of the currency cards. */
    isDesktop?: boolean;
    /** A search is typed (desktop: the settled friends it finds are listed open). */
    isSearching?: boolean;
    /** Desktop: the friends shown with a balance, one row each (USR-014). */
    balanceFriends?: readonly KnownUser[];
}

// USR-013: loading -> skeleton, a failed first load -> error with Retry, offline with nothing
// cached -> offline notice (the page banner has Retry), then the list or the invite onboarding.
const FriendsList = ({
    currencyGroups,
    isEmpty,
    isError,
    isLoading,
    isOffline,
    onRetry,
    settledFriends,
    isDesktop = false,
    isSearching = false,
    balanceFriends = [],
}: Props) => {
    const { t } = useTranslation('friends');
    let content: ReactNode;

    if (isLoading) {
        content = <FriendsPageSkeleton />;
    } else if (isOffline) {
        content = <EmptyStatePreset name="offline" />;
    } else if (isError) {
        content = (
            <EmptyStatePreset
                name="loadError"
                title={t('loadErrorTitle')}
                description={t('loadErrorDescription')}
                onRetry={onRetry}
            />
        );
    } else if (isEmpty) {
        content = <FriendInviteEmptyState />;
    } else if (isDesktop) {
        content = (
            <FriendsDesktopSections
                balanceFriends={balanceFriends}
                settledFriends={settledFriends}
                isSearching={isSearching}
            />
        );
    } else {
        // #1008: list sections stack 24 apart.
        content = (
            <ListSections>
                {currencyGroups.map(group => (
                    <CurrencyGroupCard
                        key={group.currency}
                        currency={group.currency}
                        net={group.net}
                        friends={group.friends}
                    />
                ))}

                {settledFriends.length > 0 && <SettledUpCard friends={settledFriends} />}
            </ListSections>
        );
    }

    return (
        <Flex direction="column" gap="4">
            {content}
        </Flex>
    );
};

export { FriendsList };
