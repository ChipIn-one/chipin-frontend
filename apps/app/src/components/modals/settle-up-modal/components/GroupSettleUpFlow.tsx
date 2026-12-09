import { useEffect, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { ArrowLeftRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useCreateSettlement } from 'hooks/useLedgerMutations';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectGroupSettlementOptions } from 'store/groupsSelectors';

import { Badge } from 'basics/badges';
import { Button } from 'basics/buttons';
import { OverlayScroll } from 'basics/overlays';
import { OnlineOnly } from 'components/online-only';

import { type ModalNavigation, type ModalRoute, ModalRouter } from '../../modal-router';
import { type DebtOption, getDebtOptions } from '../internal';
import { useSettleUpRefusal } from '../internal/useSettleUpRefusal';
import type { GroupSettleUpProps } from '../types';

import { DebtSelectionStep } from './DebtSelectionStep';
import { SettlementFormContent } from './SettlementFormContent';
import { SettleUpQueuedHint } from './SettleUpQueuedHint';

const SETTLEMENT_ROUTES = {
    CHOOSE: 'choose',
    PAYMENT: 'payment',
} as const;

type SettlementRouteId = (typeof SETTLEMENT_ROUTES)[keyof typeof SETTLEMENT_ROUTES];

const GroupSettleUpFlow = ({
    group,
    memberId,
    isOpened: isOpenedProp,
    onOpenChange: onOpenChangeProp,
}: GroupSettleUpProps) => {
    const { t } = useTranslation(['group', 'common', 'friends']);
    const currentUser = useSelfUser();
    const { createSettlement } = useCreateSettlement();
    const isControlled = isOpenedProp !== undefined;
    const [isOpenedInternal, setIsOpenedInternal] = useState(false);
    const isOpened = isOpenedProp ?? isOpenedInternal;
    const [selectedDebt, setSelectedDebt] = useState<DebtOption | null>(null);
    const [isSettlementPending, setIsSettlementPending] = useState(false);
    const [isYouOweExpanded, setIsYouOweExpanded] = useState(false);
    const [isOwedToYouExpanded, setIsOwedToYouExpanded] = useState(false);
    // §2.9: the flow is closed entirely while settle-up needs the network it does not have.
    const isOnlineRequired = useRequiresOnline(ONLINE_ONLY_ACTIONS.settleUp);
    // 03-16a part C: refused while expenses of this group are unsent (a started payment finishes).
    const groupRefusal = useSettleUpRefusal(group.id);
    const refusal = isSettlementPending ? null : groupRefusal;
    const groupSettlementOptions = currentUser
        ? selectGroupSettlementOptions(group, currentUser.id)
        : { youOwe: [], owedToYou: [] };
    const settlementOptions = memberId
        ? {
              youOwe: groupSettlementOptions.youOwe.filter(option => option.user.id === memberId),
              owedToYou: groupSettlementOptions.owedToYou.filter(
                  option => option.user.id === memberId,
              ),
          }
        : groupSettlementOptions;
    const youOwe = getDebtOptions(settlementOptions.youOwe);
    const owedToYou = getDebtOptions(settlementOptions.owedToYou);
    const debts = [...youOwe, ...owedToYou];
    const isSettledMember = Boolean(memberId) && debts.length === 0;
    // GRP-064: opened from a member's menu with one debt, the flow starts on its payment.
    const preselectedDebt = isControlled && memberId && debts.length === 1 ? debts[0] : null;
    const [wasOpened, setWasOpened] = useState(isOpened);

    if (wasOpened !== isOpened) {
        setWasOpened(isOpened);

        if (isOpened && preselectedDebt) {
            setSelectedDebt(preselectedDebt);
        }
    }
    // Prevent submitting stale debt data. Retain the snapshot only while
    // this modal's already-started settlement request is completing.
    const selectedOption = selectedDebt
        ? (debts.find(
              debt =>
                  debt.user.id === selectedDebt.user.id &&
                  debt.balance.net.currency === selectedDebt.balance.net.currency,
          ) ?? (isSettlementPending ? selectedDebt : undefined))
        : undefined;

    const onOpenChange = (isOpen: boolean) => {
        setIsOpenedInternal(isOpen);
        onOpenChangeProp?.(isOpen);

        if (!isOpen) {
            setSelectedDebt(null);
            setIsYouOweExpanded(false);
            setIsOwedToYouExpanded(false);
        }
    };

    // §2.9: the network went away with the flow open: it is closed (and stays closed when the
    // network comes back), as if the user closed it.
    // N4: a payment already sent finishes first. A controlled flow is closed by its owner (an
    // effect: a parent's state is not set while this renders); until then it shows closed.
    const isClosedOffline = isOpened && isOnlineRequired && !isSettlementPending;

    if (isClosedOffline && !isControlled) {
        onOpenChange(false);
    }

    useEffect(() => {
        if (isClosedOffline && isControlled) {
            onOpenChangeProp?.(false);
        }
    }, [isClosedOffline, isControlled, onOpenChangeProp]);

    const renderRefusal = (
        navigation: ModalNavigation<SettlementRouteId>,
        reason: 'queued' | 'checking',
    ) => (
        <OverlayScroll>
            <SettleUpQueuedHint isGroup reason={reason} onClose={navigation.close} />
        </OverlayScroll>
    );

    const routes: Record<SettlementRouteId, ModalRoute<SettlementRouteId>> = {
        [SETTLEMENT_ROUTES.CHOOSE]: {
            title: t('group:page.settleUp.chooseDebtTitle'),
            accessibleDescription: t('group:page.settleUp.chooseDebtAccessibleDescription'),
            render: navigation =>
                refusal !== null ? (
                    renderRefusal(navigation, refusal)
                ) : (
                    // A pick (L7): choosing a debt moves on, so there is no action bar and no
                    // Cancel next to the close control.
                    <OverlayScroll>
                        <DebtSelectionStep
                            youOwe={youOwe}
                            owedToYou={owedToYou}
                            isYouOweExpanded={isYouOweExpanded}
                            isOwedToYouExpanded={isOwedToYouExpanded}
                            onToggleYouOwe={() => setIsYouOweExpanded(isExpanded => !isExpanded)}
                            onToggleOwedToYou={() =>
                                setIsOwedToYouExpanded(isExpanded => !isExpanded)
                            }
                            onSelect={debt => {
                                setSelectedDebt(debt);
                                navigation.push(SETTLEMENT_ROUTES.PAYMENT);
                            }}
                        />
                    </OverlayScroll>
                ),
        },
        [SETTLEMENT_ROUTES.PAYMENT]: {
            // Owner Q5 (#1010): the entry and the title are both "Settle up".
            title: t('friends:settleUp.title'),
            accessibleDescription: t('friends:settleUp.noMoneyMoves'),
            render: navigation =>
                refusal !== null ? (
                    renderRefusal(navigation, refusal)
                ) : selectedOption ? (
                    <SettlementFormContent
                        key={selectedOption.user.id + '-' + selectedOption.balance.net.currency}
                        friend={selectedOption.user}
                        balances={selectedOption.balances}
                        initialCurrency={selectedOption.balance.net.currency}
                        onSubmit={settlement => {
                            setIsSettlementPending(true);

                            return createSettlement({
                                settlement: { ...settlement, groupId: group.id },
                            }).finally(() => setIsSettlementPending(false));
                        }}
                        onClose={navigation.close}
                    />
                ) : (
                    <OverlayScroll>
                        <Text color={PROP_COLOR.neutral}>{t('group:page.balances.settled')}</Text>
                    </OverlayScroll>
                ),
        },
    };

    // BAL-023: a member with nothing left to settle gets a status badge, not a disabled action. An
    // open flow stays mounted (a payment that just settled the debt finishes and closes it).
    if (isSettledMember && !isOpened && !isControlled) {
        // The wrapper takes the row's stretch on mobile, so the badge keeps its own width.
        return (
            <Flex flexShrink="0">
                <Badge>{t('group:page.balances.settledBadge')}</Badge>
            </Flex>
        );
    }

    return (
        <ModalRouter<SettlementRouteId>
            isOpened={isOpened && !isClosedOffline}
            onOpenChange={onOpenChange}
            initialRoute={preselectedDebt ? SETTLEMENT_ROUTES.PAYMENT : SETTLEMENT_ROUTES.CHOOSE}
            routes={routes}
            // #1010: while the payment is recorded nothing dismisses the flow or steps back.
            isCloseDisabled={isSettlementPending}
            isBackDisabled={isSettlementPending}
            triggerElement={
                isControlled ? undefined : (
                    <OnlineOnly action={ONLINE_ONLY_ACTIONS.settleUp}>
                        <Button
                            variant="secondary"
                            size="sm"
                            leadingIcon={<ArrowLeftRightIcon aria-hidden="true" />}
                            disabled={debts.length === 0}
                        >
                            {t('common:buttons.settleUp')}
                        </Button>
                    </OnlineOnly>
                )
            }
        />
    );
};

export { GroupSettleUpFlow };
