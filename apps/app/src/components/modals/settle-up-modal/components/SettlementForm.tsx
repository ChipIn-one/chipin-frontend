import { useTranslation } from 'react-i18next';

import { OverlayScroll, Sheet } from 'basics/overlays';

import type { SettlementFormProps } from '../internal';
import { useSettleUpRefusal } from '../internal/useSettleUpRefusal';

import { SettlementFormContent } from './SettlementFormContent';
import { SettleUpQueuedHint } from './SettleUpQueuedHint';

/** Settle up with a friend (owner Q5, #1010): a Sheet titled "Settle up", a 480 Dialog from `sm`. */
const SettlementForm = ({
    isOpened,
    onOpenChange,
    friend,
    balances,
    initialCurrency,
    onSubmit,
}: SettlementFormProps) => {
    const { t } = useTranslation('friends');
    const refusal = useSettleUpRefusal(null);

    return (
        <Sheet
            open={isOpened}
            onOpenChange={onOpenChange}
            title={t('friends:settleUp.title')}
            description={t('friends:settleUp.noMoneyMoves')}
            ownBody
        >
            {refusal !== null ? (
                <OverlayScroll>
                    <SettleUpQueuedHint
                        isGroup={false}
                        reason={refusal}
                        onClose={() => onOpenChange(false)}
                    />
                </OverlayScroll>
            ) : (
                <SettlementFormContent
                    friend={friend}
                    balances={balances}
                    initialCurrency={initialCurrency}
                    onSubmit={onSubmit}
                    onClose={() => onOpenChange(false)}
                />
            )}
        </Sheet>
    );
};

export { SettlementForm };
