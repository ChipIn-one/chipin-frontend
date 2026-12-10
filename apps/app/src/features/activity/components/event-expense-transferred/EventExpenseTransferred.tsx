import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { Redo2Icon, Undo2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ExpenseTransferActivityEvent } from 'entities/activity';
import { isUserTime24H } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

import { RelativeTime } from 'basics';

import { EventFrame } from '../activity-event/EventFrame';
import { EventIcon } from '../activity-event/EventIcon';

interface Props {
    event: ExpenseTransferActivityEvent;
}

const getDescriptionKey = (reason: string): string => {
    switch (reason) {
        case 'KICK':
            return 'event.expenseTransferKickDescription';
        case 'LEAVE':
            return 'event.expenseTransferLeaveDescription';
        case 'GROUP_DELETED':
            return 'event.expenseTransferGroupDeletedDescription';
        default:
            return 'event.expenseTransferDefaultDescription';
    }
};

const EventExpenseTransferred = ({ event }: Props) => {
    const isTime24H = useUserSetting(isUserTime24H);
    const { t } = useTranslation('activity');
    const isTransferredFrom = event.action === ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_FROM;
    const titleKey = isTransferredFrom
        ? 'event.expenseTransferredFromTitle'
        : 'event.expenseTransferredToTitle';

    return (
        <EventFrame>
            <Flex justify="between" align="center" gap="3">
                <Flex gap="4" align="center" minWidth="0">
                    <EventIcon event={event}>
                        <Avatar
                            size="4"
                            variant="soft"
                            color={isTransferredFrom ? PROP_COLOR.warning : PROP_COLOR.info}
                            fallback={
                                isTransferredFrom ? (
                                    <Undo2Icon size={28} />
                                ) : (
                                    <Redo2Icon size={28} />
                                )
                            }
                        />
                    </EventIcon>
                    <Flex direction="column" gap="1" minWidth="0">
                        <Text size="3" weight="medium" as="p">
                            {t(titleKey, { group: event.metadata.groupName })}
                        </Text>
                        <Text size="2" color={PROP_COLOR.neutral} as="p">
                            {t(getDescriptionKey(event.metadata.reason))}
                        </Text>
                    </Flex>
                </Flex>

                <Flex direction="column" align="end" flexShrink="0">
                    <Text size="2" weight="medium" color={PROP_COLOR.neutral} as="p">
                        {t('event.expenseTransferCount', {
                            count: event.metadata.transfers.length,
                        })}
                    </Text>
                    <RelativeTime createdAt={event.createdAt} isTime24H={isTime24H} />
                </Flex>
            </Flex>
        </EventFrame>
    );
};

export { EventExpenseTransferred };
