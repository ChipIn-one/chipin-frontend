import type { FriendUser, UserSummary } from 'api/chipin.types';
import type { Balance } from 'entities/balance';
import type { Group } from 'entities/groups';
import type { SettlementDraft } from 'entities/ledger';

export type SettlementUser = Pick<UserSummary, 'id' | 'displayName' | 'picture'>;

export interface FriendSettleUpProps {
    source: 'friend';
    isOpened: boolean;
    onOpenChange: (isOpen: boolean) => void;
    friend: FriendUser;
    /** The exact balances with the friend, one per currency (`net < 0`: you owe). */
    balances: readonly Balance[];
    initialCurrency: string;
    onSubmit: (settlement: SettlementDraft) => Promise<void>;
}

export interface GroupSettleUpProps {
    source: 'group';
    group: Group;
    memberId?: string;
    /**
     * Controlled open state, without a trigger (GRP-064: the pane's member menu opens it). With
     * `memberId` and exactly one debt with that member it opens on the payment, skipping Choose a
     * debt.
     */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

export type SettleUpModalProps = FriendSettleUpProps | GroupSettleUpProps;
