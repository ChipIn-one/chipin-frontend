import { getBalanceDirection } from 'helpers/currencies';
import type { Money } from 'shared/money';
import type { GroupCardViewModel } from 'store/groupsSelectors';

type GroupNetTone = 'owed' | 'owe' | 'settled';

interface GroupNetView {
    /** The colour of the net (DSH-001): owed, owing or neutral (also for an `N/A` net). */
    tone: GroupNetTone;
    /** The direction words under the net; `null` for a settled group or a neutral zero. */
    direction: 'owed' | 'owe' | null;
    /** The source-currency net (one other currency) or the count of currencies (several). */
    secondary: { kind: 'source'; money: Money } | { kind: 'currencies'; count: number } | null;
}

/**
 * The DSH-001 net of a group as the group card and the group row show it: its tone, its direction
 * words (also for an `N/A` net when one signed source-currency balance makes it unambiguous) and
 * its secondary currency indicator.
 */
const getGroupNetView = (model: GroupCardViewModel): GroupNetView => {
    const tone = model.netAmount === null ? 'settled' : getBalanceDirection(model.netAmount);
    const directionAmount =
        model.netAmount ?? (model.activeCurrencyCount === 1 ? model.sourceCurrencyBalance : null);
    const directionKind =
        directionAmount === null ? 'settled' : getBalanceDirection(directionAmount);
    const direction = !model.isSettled && directionKind !== 'settled' ? directionKind : null;
    let secondary: GroupNetView['secondary'] = null;

    if (
        !model.isSettled &&
        model.activeCurrencyCount === 1 &&
        model.sourceCurrencyBalance &&
        model.sourceCurrencyBalance.currency !== model.netCurrency
    ) {
        secondary = { kind: 'source', money: model.sourceCurrencyBalance };
    } else if (!model.isSettled && model.activeCurrencyCount > 1) {
        secondary = { kind: 'currencies', count: model.activeCurrencyCount };
    }

    return { tone, direction, secondary };
};

export { getGroupNetView, type GroupNetView };
