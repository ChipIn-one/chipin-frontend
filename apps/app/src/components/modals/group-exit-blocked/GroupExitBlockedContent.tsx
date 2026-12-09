import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { partitionBalances } from 'entities/balance';
import type { Group } from 'entities/groups';
import type { Money } from 'shared/money';

import { Avatar, AvatarStack } from 'basics/avatar';
import { BalanceText } from 'basics/balance-text';
import { Banner } from 'basics/banner';
import { List, ListRow, RowAmount } from 'basics/list';
import { Amount } from 'basics/numbers';
import { MemberRow } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import type { OthersBlockingRow, SelfBlockingRow } from './blockingRows';
import type { GroupExitBlock } from './useGroupExitBlock';

import styles from './GroupExitBlockedContent.module.css';

/** Which confirm shows the rows: it picks the notes and the "all settled" line. */
export type GroupExitKind = 'leave' | 'kick' | 'delete';

interface Props {
    kind: GroupExitKind;
    group: Group;
    block: GroupExitBlock;
}

const identity = (money: Money): Money => money;

const SelfRow = ({ row, group }: { row: SelfBlockingRow; group: Group }) => {
    const { t } = useTranslation('group');
    const { owed, owe } = partitionBalances(row.nets, identity);
    const description = (
        <BalanceText
            owed={owed}
            owe={owe}
            labels={{ owed: t('exitBlocked.owesYou'), owe: t('exitBlocked.youOwe') }}
        />
    );

    if (!row.user) {
        // A former member (KB BAL-036): only the 409 knows the debt; the group's Settle up lists
        // active members only.
        return (
            <ListRow
                height="double"
                leading={<Avatar seed={row.counterpartId} decorative />}
                title={t('exitBlocked.formerMember')}
                description={description}
            />
        );
    }

    return (
        <MemberRow
            user={row.user}
            description={description}
            // An open settle-up stays mounted while its payment settles the debt; then "Settled".
            trailing={<SettleUpModal source="group" group={group} memberId={row.user.id} />}
        />
    );
};

const OthersRow = ({ row }: { row: OthersBlockingRow }) => {
    const { t } = useTranslation('group');
    const debtorName = row.debtor?.displayName ?? t('exitBlocked.formerMember');
    const creditorName = row.creditor?.displayName ?? t('exitBlocked.formerMember');

    return (
        <ListRow
            height="double"
            leading={
                <AvatarStack
                    size={32}
                    people={[
                        { id: row.debtorId, displayName: debtorName, picture: row.debtor?.picture },
                        {
                            id: row.creditorId,
                            displayName: creditorName,
                            picture: row.creditor?.picture,
                        },
                    ]}
                />
            }
            title={t('exitBlocked.pair', { debtor: debtorName, creditor: creditorName })}
            description={t('exitBlocked.onlyThey')}
            trailing={
                <RowAmount
                    amount={row.amounts.map((amount, index) => (
                        <Fragment key={amount.currency}>
                            {index > 0 ? ' · ' : null}
                            <Amount type="summary" money={amount} tokenCode={amount.currency} />
                        </Fragment>
                    ))}
                />
            }
        />
    );
};

/**
 * The blocked state under a leave, kick or delete confirm (#1076): who to settle with, the friends
 * note and how many debts are left; once every row is settled while it is open, a success line.
 */
const GroupExitBlockedContent = ({ kind, group, block }: Props) => {
    const { t } = useTranslation('group');

    if (block.status === 'unblocked') {
        return (
            <Banner variant="success" role="status">
                {t(`exitBlocked.allSettled.${kind}`)}
            </Banner>
        );
    }

    if (block.status !== 'blocked') {
        return null;
    }

    return (
        <div className={styles.root}>
            {block.isRejected ? (
                <Banner variant="warning" role="alert">
                    {t('exitBlocked.changed')}
                </Banner>
            ) : null}
            <List dividerInset="leading">
                {block.rows.map(row =>
                    row.kind === 'self' ? (
                        <SelfRow key={row.key} row={row} group={group} />
                    ) : (
                        <OthersRow key={row.key} row={row} />
                    ),
                )}
            </List>
            <p className={styles.note}>
                {t(kind === 'leave' ? 'exitBlocked.friendsNote' : 'exitBlocked.friendsNoteOthers')}
            </p>
            <p className={styles.hint} role="status">
                {t('exitBlocked.left', { count: block.remaining })}
            </p>
        </div>
    );
};

export { GroupExitBlockedContent };
