import { Flex } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { KnownUser } from 'entities/users';

import { EmptyStatePreset } from 'components/empty-state-preset';
import { FriendsPageSkeleton } from 'components/skeletons';

import { FriendInviteEmptyState } from './FriendInviteEmptyState';
import { FriendsSections } from './FriendsSections';

interface Props {
    isEmpty: boolean;
    /** The first load failed with nothing cached. */
    isError: boolean;
    isLoading: boolean;
    /** The first load waits for the network with nothing cached. */
    isOffline: boolean;
    onRetry: () => void;
    settledFriends: readonly KnownUser[];
    /** A search is typed: the settled friends it finds are listed open. */
    isSearching?: boolean;
    /** The friends shown with a balance, one row each (USR-014). */
    balanceFriends?: readonly KnownUser[];
}

// USR-013: loading -> skeleton, a failed first load -> error with Retry, offline with nothing
// cached -> offline notice (the page banner has Retry), then the list or the invite onboarding.
const FriendsList = ({
    isEmpty,
    isError,
    isLoading,
    isOffline,
    onRetry,
    settledFriends,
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
    } else {
        // USR-014 at every width: one row per friend, never once per currency.
        content = (
            <FriendsSections
                balanceFriends={balanceFriends}
                settledFriends={settledFriends}
                isSearching={isSearching}
            />
        );
    }

    return (
        <Flex direction="column" gap="4">
            {content}
        </Flex>
    );
};

export { FriendsList };
