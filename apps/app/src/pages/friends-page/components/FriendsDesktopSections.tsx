import { useId, useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { FriendCurrencyGroup, KnownUser } from 'entities/users';

import { AvatarStack } from 'basics/avatar';
import { List, ListRow, ListSection, ListSections, RowValue, SectionHeader } from 'basics/list';
import { FriendRow } from 'components/list-rows';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';

import { FriendActionsDropdown } from './FriendActionsDropdown';
import { FriendListItem } from './FriendListItem';
import { SettledUpCard } from './SettledUpCard';

import styles from './FriendsDesktopSections.module.css';

/** The avatars of the collapsed "Settled up" row (board d1235 Friends: three, no counter). */
const SETTLED_STACK_SIZE = 3;

/**
 * USR-014: the friends with nothing owed as one collapsed row (most friends are settled up, owner
 * 2026-12-08): three avatars, "Settled up", "N friends · nothing owed", Show and a chevron. It
 * expands the list in place under it (`aria-expanded`), Hide folds it again.
 */
interface SettledUpToggleProps {
    friends: readonly KnownUser[];
    isOpen: boolean;
    onToggle: () => void;
}

const SettledUpToggle = ({ friends, isOpen, onToggle }: SettledUpToggleProps) => {
    const { t } = useTranslation(['friends', 'common']);
    const listId = useId();

    return (
        <ListSection>
            <List>
                <ListRow
                    as="button"
                    height="double"
                    leading={
                        // The row's text names it; the faces are decoration here.
                        <span aria-hidden="true" className={styles.stack}>
                            <AvatarStack
                                people={friends
                                    .slice(0, SETTLED_STACK_SIZE)
                                    .map(({ user }) => user)}
                                max={SETTLED_STACK_SIZE}
                                size={32}
                            />
                        </span>
                    }
                    title={t('common:balances.settledUp')}
                    description={t('friends:desktop.settled.summary', { count: friends.length })}
                    trailing={
                        <span className={styles.toggleTrailing}>
                            <RowValue>
                                {isOpen
                                    ? t('friends:desktop.settled.hide')
                                    : t('friends:desktop.settled.show')}
                            </RowValue>
                            <ChevronDownIcon
                                size={16}
                                aria-hidden="true"
                                className={styles.chevron}
                                data-open={isOpen}
                            />
                        </span>
                    }
                    aria-expanded={isOpen}
                    aria-controls={listId}
                    onClick={onToggle}
                />
            </List>
            <div id={listId} hidden={!isOpen}>
                {isOpen ? (
                    <List dividerInset="leading">
                        {friends.map(friend => (
                            <FriendRow
                                key={friend.user.id}
                                user={friend.user}
                                actions={<FriendActionsDropdown friend={friend} />}
                            />
                        ))}
                    </List>
                ) : null}
            </div>
        </ListSection>
    );
};

interface Props {
    currencyGroups: readonly FriendCurrencyGroup[];
    settledFriends: readonly KnownUser[];
    /** A search is typed: the settled friends it finds are listed open, not folded. */
    isSearching: boolean;
}

/**
 * USR-014, the desktop friends list (from `lg`, #1235): "With balances", one row per friend and
 * currency (a friend with several currencies says how many), then the settled friends folded into
 * one row. While a search is typed the settled friends it matches are listed under "Settled up"
 * as below `lg`, so the search still finds them.
 */
const FriendsDesktopSections = ({ currencyGroups, settledFriends, isSearching }: Props) => {
    const { t } = useTranslation('friends');
    // Held here, not in the row: typing a search swaps the row for the open list, and clearing it
    // brings the row back as it was.
    const [isSettledOpen, setIsSettledOpen] = useState(false);
    const entries = currencyGroups.flatMap(group => group.friends);

    return (
        <ListSections>
            {entries.length > 0 ? (
                <ListSection>
                    <SectionHeader title={t('desktop.withBalances')} />
                    <div className={styles.withBalances}>
                        <List dividerInset="leading">
                            {entries.map(({ friend, balance }) => (
                                <FriendListItem
                                    key={`${friend.user.id}:${balance.net.currency}`}
                                    friend={friend}
                                    balance={balance}
                                    description={
                                        friend.balances.length > 1
                                            ? t('desktop.currencyCount', {
                                                  count: friend.balances.length,
                                              })
                                            : undefined
                                    }
                                />
                            ))}
                        </List>
                        {/* §3: the balances exclude unsent operations (shown only while there are some). */}
                        <OutboxBalanceCaption />
                    </div>
                </ListSection>
            ) : null}
            {settledFriends.length > 0 ? (
                isSearching ? (
                    <SettledUpCard friends={settledFriends} />
                ) : (
                    <SettledUpToggle
                        friends={settledFriends}
                        isOpen={isSettledOpen}
                        onToggle={() => setIsSettledOpen(open => !open)}
                    />
                )
            ) : null}
        </ListSections>
    );
};

export { FriendsDesktopSections };
