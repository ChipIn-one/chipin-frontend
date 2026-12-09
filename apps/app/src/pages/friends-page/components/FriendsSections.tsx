import { useId, useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import type { RateLookup } from 'entities/balance';
import { getFriendNet, type KnownUser } from 'entities/users';
import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';
import { type CurrencyCode, isZero } from 'shared/money';

import { Avatar, AvatarStack } from 'basics/avatar';
import {
    List,
    ListRow,
    ListSection,
    ListSections,
    RowAmount,
    RowValue,
    SectionHeader,
} from 'basics/list';
import { Amount } from 'basics/numbers';
import { FriendRow } from 'components/list-rows';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';
import { FriendsPageSkeleton } from 'components/skeletons';

import { FriendActionsDropdown } from './FriendActionsDropdown';
import { SettledUpCard } from './SettledUpCard';
import { useFriendsConversion } from './useFriendsConversion';

import styles from './FriendsSections.module.css';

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

const ROW_TONE = { owed: 'owed', owe: 'owing' } as const;
/** Before a statement line's converted amount ("~50 USD"): as the row's net (DSH-001). */
const CONVERTED_PREFIX = '~';

interface FriendNetItemProps {
    friend: KnownUser;
    target: CurrencyCode;
    rateOf: RateLookup;
}

/**
 * USR-014, one friend of "With balances": avatar and name, the net in the default currency as
 * the group row shows a group's (DSH-001: compact, `~` when converted, `N/A` without a rate, the
 * debt colour and words, a neutral zero when debts cancel out), and the actions menu. A friend
 * with balances in several currencies says how many as a toggle under the name; it opens the
 * statement in place under the row: each currency's exact amount and, for another currency than
 * the default, its converted amount (`N/A` without a rate). A friend with one balance in another
 * currency shows its exact amount under the name instead ("25.00 EUR"), with no toggle. The row
 * is static (its controls are its menu and the toggle), so no control sits inside another.
 */
const FriendNetItem = ({ friend, target, rateOf }: FriendNetItemProps) => {
    const { t } = useTranslation(['friends', 'dashboard']);
    const statementId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const { net, conversionState, direction, lines } = getFriendNet(friend, target, rateOf);
    const isMulti = lines.length > 1;
    const [onlyLine] = lines;
    // One balance in another currency than the default: its exact amount under the name.
    const foreignLine =
        lines.length === 1 &&
        onlyLine &&
        onlyLine.balance.currency !== target &&
        !friend.hasUnreadableBalance
            ? onlyLine
            : null;
    // Settle up opens on the default currency's balance when there is one, else the first.
    const settleBalance =
        friend.balances.find(({ net: money }) => money.currency === target && !isZero(money)) ??
        friend.balances.find(({ net: money }) => !isZero(money));
    const word = (kind: 'owed' | 'owe') =>
        t(kind === 'owed' ? 'friends:desktop.row.owesYou' : 'friends:desktop.row.youOwe');

    const amount = (
        <RowAmount
            tone={net === null || direction === null ? 'settled' : ROW_TONE[direction]}
            word={
                direction === null ? undefined : (
                    // Its own debt colour: with an `N/A` net the amount stays neutral (DSH-001).
                    <span className={styles[direction]} data-tone={direction}>
                        {word(direction)}
                    </span>
                )
            }
            amount={
                net === null ? (
                    t('dashboard:groupsCard.unavailable')
                ) : (
                    <Amount
                        money={net}
                        customPrefix={
                            conversionState === GROUP_NET_CONVERSION_STATES.CONVERTED
                                ? '~'
                                : undefined
                        }
                        tokenCode={target}
                        type="summary"
                    />
                )
            }
        />
    );

    return (
        <div>
            <ListRow
                height="double"
                leading={
                    <Avatar
                        name={friend.user.displayName}
                        src={friend.user.picture}
                        seed={friend.user.id}
                        decorative
                    />
                }
                title={friend.user.displayName}
                description={
                    isMulti ? (
                        <button
                            type="button"
                            className={styles.currencies}
                            aria-label={t('friends:desktop.currencyCountLabel', {
                                name: friend.user.displayName,
                                count: lines.length,
                            })}
                            aria-expanded={isOpen}
                            aria-controls={statementId}
                            onClick={() => setIsOpen(open => !open)}
                        >
                            {t('friends:desktop.currencyCount', { count: lines.length })}
                            <ChevronDownIcon
                                size={14}
                                aria-hidden="true"
                                className={styles.chevron}
                                data-open={isOpen}
                            />
                        </button>
                    ) : foreignLine ? (
                        <Amount
                            money={foreignLine.balance}
                            tokenCode={foreignLine.balance.currency}
                        />
                    ) : undefined
                }
                trailing={
                    <>
                        {amount}
                        <FriendActionsDropdown friend={friend} balance={settleBalance} />
                    </>
                }
            />
            {isMulti ? (
                <div id={statementId} hidden={!isOpen}>
                    {isOpen ? (
                        <ul
                            className={styles.statement}
                            aria-label={t('friends:desktop.row.statement', {
                                name: friend.user.displayName,
                            })}
                        >
                            {lines.map(({ balance, converted }) => {
                                const lineDirection = getBalanceDirection(balance);
                                const kind = lineDirection === 'settled' ? null : lineDirection;

                                return (
                                    <li key={balance.currency} className={styles.line}>
                                        <span className={styles.tile} aria-hidden="true">
                                            {balance.currency}
                                        </span>
                                        <span
                                            className={cx(styles.lineAmount, kind && styles[kind])}
                                        >
                                            {/* The amount stays on one line; only the words wrap. */}
                                            <span className={styles.nowrap}>
                                                <Amount
                                                    money={balance}
                                                    tokenCode={balance.currency}
                                                />
                                            </span>{' '}
                                            {kind ? word(kind) : null}
                                        </span>
                                        {balance.currency === target ? null : (
                                            <span className={styles.converted}>
                                                {converted ? (
                                                    <Amount
                                                        money={converted}
                                                        tokenCode={target}
                                                        customPrefix={CONVERTED_PREFIX}
                                                        type="summary"
                                                    />
                                                ) : (
                                                    t('dashboard:groupsCard.unavailable')
                                                )}
                                            </span>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};

interface Props {
    /** The friends shown with a balance, readable or not (after the search), once each. */
    balanceFriends: readonly KnownUser[];
    settledFriends: readonly KnownUser[];
    /** A search is typed: the settled friends it finds are listed open, not folded. */
    isSearching: boolean;
}

/**
 * USR-014, the friends list at every width (#1235): "With balances", one row per friend with the
 * net in the default currency (a friend with several currencies says how many and opens the
 * statement; never once per currency), then the settled friends folded into one row. While a
 * search is typed the settled friends it matches are listed under "Settled up", so the search
 * still finds them. While the rates' first load is pending the list shows its skeleton.
 */
const FriendsSections = ({ balanceFriends, settledFriends, isSearching }: Props) => {
    const { t } = useTranslation('friends');
    // Held here, not in the row: typing a search swaps the row for the open list, and clearing it
    // brings the row back as it was.
    const [isSettledOpen, setIsSettledOpen] = useState(false);
    const { target, rateOf, isLoading } = useFriendsConversion();

    if (isLoading && balanceFriends.length > 0) {
        return <FriendsPageSkeleton />;
    }

    return (
        <ListSections>
            {balanceFriends.length > 0 ? (
                <ListSection>
                    <SectionHeader title={t('desktop.withBalances')} />
                    <div className={styles.withBalances}>
                        <List dividerInset="leading">
                            {balanceFriends.map(friend => (
                                <FriendNetItem
                                    key={friend.user.id}
                                    friend={friend}
                                    target={target}
                                    rateOf={rateOf}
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

export { FriendsSections };
