import { useMemo, useState } from 'react';
import { Container, Flex, Skeleton } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { getFriendsView } from 'entities/users';
import { useIsDesktop } from 'hooks/common';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { isZero } from 'shared/money';

import { SearchField } from 'basics/field';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { useTitleFocusLatch } from 'basics/top-bar';
import { SupportingPaneLayout } from 'components/internal-page-layout';
import { RefreshErrorRow } from 'components/refresh-error-row';

import { FriendsList, FriendsTopBar } from './components';
import { FriendsDesktopTopBar } from './components/FriendsDesktopTopBar';
import { FriendsPane } from './components/FriendsPane';

const FriendsPage = () => {
    const { t } = useTranslation('friends');
    const { friends, isError, isLoading, isOffline, hasRefreshError, refetch } = useKnownUsers();
    const pullToRefresh = usePullToRefresh(refetch);
    const [search, setSearch] = useState('');
    const isDesktop = useIsDesktop();
    // DSH-029: the title takes the focus once per opening, not again when the window crosses `lg`.
    const titleFocusLatch = useTitleFocusLatch();

    // USR-013: only a loaded, empty list is "no friends". A failed first load (or one waiting for
    // the network) with nothing cached is an error or offline state; with data the list stays and
    // the offline banner alone says so.
    const isEmptyFriends = friends?.length === 0;

    // USR-014: Totals stays while any friend has a balance, whatever the search finds.
    // `hasBalances` counts non-zero and unreadable balances (an unreadable one shows `N/A`), so
    // friends with only zero-net balances do not show the card.
    const hasBalances = useMemo(
        () =>
            friends?.some(
                friend =>
                    friend.hasUnreadableBalance ||
                    friend.balances.some(balance => !isZero(balance.net)),
            ) ?? false,
        [friends],
    );

    // USR-014: no currency filter at any width; one row per friend.
    const { currencyGroups, settledFriends, balanceFriends } = useMemo(
        () => getFriendsView(friends ?? [], search),
        [friends, search],
    );

    // At rest: the keyboard opens only on the user's tap (AGENTS.md 22).
    const searchField = (
        <Flex direction="column" mb="5">
            <SearchField
                label={t('searchPlaceholder')}
                placeholder={t('searchPlaceholder')}
                value={search}
                onValueChange={setSearch}
            />
        </Flex>
    );

    const list = (
        <FriendsList
            isEmpty={isEmptyFriends}
            isError={isError}
            isLoading={isLoading}
            isOffline={isOffline}
            onRetry={() => void refetch()}
            settledFriends={settledFriends}
            isSearching={search.trim() !== ''}
            balanceFriends={balanceFriends}
        />
    );

    if (isDesktop) {
        // USR-014 from `lg` (#1235): the title row, the search at rest and the list in the content
        // pane; Invite a friend and Totals (of the friends shown) in the pane.
        return (
            <Container size="4" pb="6">
                <SupportingPaneLayout
                    pane={
                        // DSH-025: an empty list shows the invite onboarding as its one entry.
                        isEmptyFriends ? undefined : (
                            <FriendsPane
                                balanceFriends={balanceFriends}
                                currencyGroups={currencyGroups}
                                isLoading={isLoading}
                                hasBalances={hasBalances}
                            />
                        )
                    }
                    paneLabel={t('desktop.paneLabel')}
                >
                    <FriendsDesktopTopBar
                        isFriendsEmpty={isEmptyFriends}
                        titleFocusLatch={titleFocusLatch}
                    />
                    <PullToRefresh
                        onRefresh={pullToRefresh.onRefresh}
                        disabled={pullToRefresh.isDisabled}
                    >
                        {/* No search over no list: an empty one, or a failed first load. */}
                        {isEmptyFriends || isError ? null : searchField}
                        {/* A failed refresh with the list shown: the list stays, Retry reads again. */}
                        {hasRefreshError && <RefreshErrorRow onRetry={() => void refetch()} />}
                        {list}
                    </PullToRefresh>
                </SupportingPaneLayout>
            </Container>
        );
    }

    // USR-014 below `lg`: the same list (the search, "With balances", "Settled up") without the
    // pane and without a currency filter.
    return (
        <Container size="4" pb="6">
            {/* Decides the open too: widening across `lg` later takes no focus (DSH-029). */}
            <FriendsTopBar isFriendsEmpty={isEmptyFriends} titleFocusLatch={titleFocusLatch} />
            <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
                <Skeleton loading={isLoading}>{searchField}</Skeleton>
                {/* A failed refresh with the list shown: the list stays, Retry reads again. */}
                {hasRefreshError && <RefreshErrorRow onRetry={() => void refetch()} />}
                {list}
            </PullToRefresh>
        </Container>
    );
};

export { FriendsPage };
