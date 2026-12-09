import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { ArrowLeftRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { SettlementActivityEvent } from 'entities/activity';
import { useSelfUser } from 'hooks/useSelfUser';

import { Amount, LedgerScopeBadge } from 'basics';
import { Card } from 'basics/card';

import type { ActivityRowLinkProps } from '../activity-event/ActivitySelectionContext';
import { EventIcon } from '../activity-event/EventIcon';

import { SettlementParticipants } from './components';

import styles from './EventSettlement.module.css';

interface Props {
    event: SettlementActivityEvent;
    /** The activity page to open; the whole card becomes the link. */
    to?: string;
    /** The desktop Activity page's row selection (ACT-043): the link selects the row. */
    linkProps?: ActivityRowLinkProps;
}

const EventSettlement = ({ event, to, linkProps }: Props) => {
    const { t } = useTranslation('activity');
    const user = useSelfUser();
    const { groupId: routeGroupId } = useParams<{ groupId: string }>();
    const { amount, fromDisplayName, groupId, groupName, payerId, toDisplayName } = event.metadata;
    const isReversed = event.action === ACTIVITY_ACTIONS.SETTLEMENT_REVERSED;
    const isUpdated = event.action === ACTIVITY_ACTIONS.SETTLEMENT_UPDATED;
    const isCurrentUserPayer = user?.id === payerId;

    const body = (
        <Flex justify="between" align="center" gap="3">
            <Flex align="center" gap="3" minWidth="0" flexGrow="1">
                <EventIcon event={event} isActorInText={isReversed || isUpdated}>
                    <Avatar
                        size="4"
                        variant="soft"
                        color={PROP_COLOR.success}
                        fallback={<ArrowLeftRightIcon size={28} />}
                    />
                </EventIcon>
                <Flex direction="column" align="start" gap="1" minWidth="0">
                    <SettlementParticipants
                        fromDisplayName={fromDisplayName}
                        toDisplayName={toDisplayName}
                        isReversed={isReversed}
                    />
                    <Text
                        color={PROP_COLOR.neutral}
                        size="2"
                        className={isReversed ? styles.reversed : undefined}
                    >
                        {t('event.paidAmount', {
                            payer: isCurrentUserPayer ? t('event.you') : fromDisplayName,
                        })}{' '}
                        <Amount money={amount} tokenCode={amount.currency} type="summary" />
                    </Text>
                    {isReversed ? (
                        <Text size="2" color={PROP_COLOR.neutral}>
                            {t('event.settlementReversedDescription', {
                                actor: event.actorSnapshot.displayName,
                            })}
                        </Text>
                    ) : null}
                    {isUpdated ? (
                        <Text size="2" color={PROP_COLOR.neutral}>
                            {t('event.settlementUpdatedDescription', {
                                actor: event.actorSnapshot.displayName,
                            })}
                        </Text>
                    ) : null}
                </Flex>
            </Flex>

            <Flex direction="column" align="end" gap="1" flexShrink="0" maxWidth="50%">
                <LedgerScopeBadge
                    groupId={groupId ?? null}
                    groupName={groupName ?? null}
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

export { EventSettlement };
