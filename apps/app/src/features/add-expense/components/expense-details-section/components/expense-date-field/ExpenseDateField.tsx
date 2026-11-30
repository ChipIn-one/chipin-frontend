import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { useExpenseModalStore } from 'store/expenseModalStore';

import { DateField } from 'basics/field';

/**
 * The business date of an expense (#1009): a `DateField` whose calendar opens in a Sheet. The
 * store keeps a Unix time in seconds; picking a day keeps the stored time of day, clamped to now
 * on today so the timestamp is never in the future.
 */
const ExpenseDateField = () => {
    const { t } = useTranslation('group');
    const { date, setDate } = useExpenseModalStore(
        useShallow(state => ({ date: state.date, setDate: state.setDate })),
    );
    const value = new Date(date * 1000);

    const onValueChange = (day: Date) => {
        const next = new Date(value);

        next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
        // Today with a kept time of day later than now (an expense edited the next morning):
        // now, never a future timestamp.
        setDate(Math.floor(Math.min(next.getTime(), Date.now()) / 1000));
    };

    return (
        <DateField
            label={t('common:fields.date')}
            value={value}
            // An expense date is never in the future: today is the latest day.
            max={new Date()}
            onValueChange={onValueChange}
        />
    );
};

export { ExpenseDateField };
