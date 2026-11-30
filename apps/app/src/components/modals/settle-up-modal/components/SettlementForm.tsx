import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SettlementDraft } from 'entities/ledger';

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
    // #1010: while the payment is recorded the close control is disabled and nothing dismisses it.
    const [isRecording, setIsRecording] = useState(false);
    const onRecord = (settlement: SettlementDraft): Promise<void> => {
        const stop = () => setIsRecording(false);
        const request = onSubmit(settlement);
        setIsRecording(true);
        // The form reads the request itself (its errors too); this only tracks when it settles.
        void request.then(stop, stop);
        return request;
    };

    return (
        <Sheet
            open={isOpened}
            onOpenChange={onOpenChange}
            title={t('friends:settleUp.title')}
            description={t('friends:settleUp.noMoneyMoves')}
            busy={isRecording}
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
                    onSubmit={onRecord}
                    onClose={() => onOpenChange(false)}
                />
            )}
        </Sheet>
    );
};

export { SettlementForm };
