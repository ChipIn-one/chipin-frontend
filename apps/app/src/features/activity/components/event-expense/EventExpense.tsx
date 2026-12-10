import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ExpenseActivityEvent } from 'entities/activity';
import { useSelfUser } from 'hooks/useSelfUser';
import { abs, fromUnits, isZero, negate, sign, sub } from 'shared/money';

import { Amount, LedgerScopeBadge } from 'basics';
import { Card } from 'basics/card';
import { ListRow, type ListRowContentProps, RowAmount } from 'basics/list';

import { useIsActivityDayRow } from '../activity-event/ActivityFeedContext';
import type { ActivityRowLinkProps } from '../activity-event/ActivitySelectionContext';
import { eventRowClassNames } from '../activity-event/EventFrame';
import { EventIcon } from '../activity-event/EventIcon';
import { useLedgerScopeLabel } from '../activity-event/useLedgerScopeLabel';

import { ExpenseIcon } from './components';

import styles from './EventExpense.module.css';

interface Props {
    event: ExpenseActivityEvent;
    /** The activity page to open; the whole card becomes the link. */
    to?: string;
    /** The desktop Activity page's row selection (ACT-043): the link selects the row. */
    linkProps?: ActivityRowLinkProps;
}

const EventExpense = ({ event, to, linkProps }: Props) => {
    const { t } = useTranslation('activity');
    const user = useSelfUser();
    const { groupId: routeGroupId } = useParams<{ groupId: string }>();
    const { amount } = event.metadata;
    const isReversed = event.action === ACTIVITY_ACTIONS.EXPENSE_REVERSED;
    const isCurrentUserPayer = event.metadata.payerId === user?.id;

    const userShareAmount =
        event.metadata.shares?.find(share => share.userId === user?.id)?.shareAmount ??
        fromUnits(0n, amount);

    // Shares are in the expense currency (checked when mapped).
    const userExpenseDebt = isCurrentUserPayer
        ? sub(amount, userShareAmount)
        : negate(userShareAmount);
    const isUserLender = sign(userExpenseDebt) > 0;
    const debtColor = isUserLender ? PROP_COLOR.debtOwed : PROP_COLOR.debtOwing;
    const description = event.metadata.description;
    const reversedClassName = isReversed ? styles.reversed : undefined;
    const isDayRow = useIsActivityDayRow();
    const scope = useLedgerScopeLabel(event.metadata.groupId, event.metadata.groupName);

    const icon = (
        <EventIcon event={event} isActorInText={isReversed}>
            <ExpenseIcon
                action={event.action}
                category={event.metadata.category}
                subcategory={event.metadata.subcategory}
                hasCurrentUser={Boolean(user)}
                isCurrentUserPayer={isCurrentUserPayer}
            />
        </EventIcon>
    );

    if (isDayRow) {
        // DSH-030 (#1235): a row of the day card. Second line "Group · who paid" (no badge; in
        // the group's own feed "who paid" and the total); on the right the amount the viewer lent
        // or borrowed, its word under it.
        const payer = isCurrentUserPayer
            ? t('pane.youPaidMeta')
            : t('event.paidAmount', { payer: event.metadata.payerDisplayName });

        const row: ListRowContentProps = {
            height: 'double',
            leading: icon,
            title: (
                <span className={reversedClassName}>{description || t('pane.expenseTitle')}</span>
            ),
            description: (
                <>
                    <span className={reversedClassName}>
                        {scope ? (
                            `${scope} · ${payer}`
                        ) : (
                            <>
                                {payer}{' '}
                                <Amount
                                    className={reversedClassName}
                                    money={amount}
                                    tokenCode={amount.currency}
                                    type="summary"
                                />
                            </>
                        )}
                    </span>
                    {isReversed ? (
                        <span className={styles.line}>
                            {t('event.expenseReversedDescription', {
                                actor: event.actorSnapshot.displayName,
                            })}
                        </span>
                    ) : null}
                </>
            ),
            trailing: isZero(userExpenseDebt) ? undefined : (
                <span className={reversedClassName}>
                    <RowAmount
                        tone={isUserLender ? 'owed' : 'owing'}
                        amount={
                            <Amount
                                className={reversedClassName}
                                money={abs(userExpenseDebt)}
                                tokenCode={amount.currency}
                                type="summary"
                            />
                        }
                        word={t(isUserLender ? 'pane.youLent' : 'pane.youBorrowed')}
                    />
                </span>
            ),
        };

        return to ? (
            <ListRow
                {...row}
                {...linkProps}
                as="link"
                to={to}
                className={eventRowClassNames.current}
            />
        ) : (
            <ListRow {...row} />
        );
    }

    const body = (
        <Flex justify="between" align="center" gap="3">
            <Flex direction="column" gap="1" minWidth="0" flexGrow="1">
                <Flex gap="3" align="center" minWidth="0">
                    {icon}
                    <Flex direction="column" align="start" gap="1">
                        {description ? (
                            <Text size="3" weight="medium" className={reversedClassName}>
                                {description}
                            </Text>
                        ) : null}

                        <Text size="2" color={PROP_COLOR.neutral} className={reversedClassName}>
                            {t('event.paidAmount', {
                                payer: isCurrentUserPayer
                                    ? t('event.you')
                                    : event.metadata.payerDisplayName,
                            })}{' '}
                            <Amount
                                className={reversedClassName}
                                money={amount}
                                tokenCode={amount.currency}
                                type="summary"
                            />
                        </Text>
                        {isReversed ? (
                            <Text size="2" color={PROP_COLOR.neutral}>
                                {t('event.expenseReversedDescription', {
                                    actor: event.actorSnapshot.displayName,
                                })}
                            </Text>
                        ) : null}
                    </Flex>
                </Flex>
            </Flex>

            <Flex direction="column" gap="1" align="end" flexShrink="0" maxWidth="50%">
                {isZero(userExpenseDebt) ? null : (
                    <>
                        <Text className={reversedClassName} color={debtColor} size="1">
                            {t(isUserLender ? 'event.youLent' : 'event.youBorrowed')}
                        </Text>
                        <Text className={reversedClassName} color={debtColor} size="2">
                            <Amount
                                className={reversedClassName}
                                money={abs(userExpenseDebt)}
                                tokenCode={amount.currency}
                                type="summary"
                            />
                        </Text>
                    </>
                )}
                <LedgerScopeBadge
                    groupId={event.metadata.groupId ?? null}
                    groupName={event.metadata.groupName ?? null}
                    currentGroupId={routeGroupId}
                />
            </Flex>
        </Flex>
    );

    // The whole card is the link to the activity page (#1012 Card), or a static card.
    return to ? (
        <Card as="link" to={to} className={styles.card} {...linkProps}>
            {body}
        </Card>
    ) : (
        <Card className={styles.card}>{body}</Card>
    );
};

export { EventExpense };
