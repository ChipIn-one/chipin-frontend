import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { ArrowLeftRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { Money } from 'shared/money';

import { RowAmount } from 'basics/list';
import { Amount } from 'basics/numbers';

import { RecipeRow, type RecipeTargetProps } from './RecipeRow';

interface SettlementRowOwnProps {
    /** Who paid whom ("You paid Sam"): names stay primary text. */
    title: ReactNode;
    /** Secondary line: group and date. */
    description?: ReactNode;
    amount: Money;
    currency: string;
}

type Props = SettlementRowOwnProps & RecipeTargetProps;

/**
 * One payment (#1008 recipe): a neutral swap tile, title, the amount in text colours with the word
 * "payment". A payment is not a debt, so it never takes a debt colour.
 */
const SettlementRow = ({ title, description, amount, currency, ...target }: Props) => {
    const { t } = useTranslation('activity');

    return (
        <RecipeRow
            {...target}
            leading={
                <Avatar
                    size="3"
                    radius="medium"
                    variant="soft"
                    color={PROP_COLOR.neutral}
                    fallback={<ArrowLeftRightIcon size={20} aria-hidden="true" />}
                />
            }
            title={title}
            description={description}
            trailing={
                <RowAmount
                    tone="neutral"
                    word={t('event.payment')}
                    amount={<Amount money={amount} tokenCode={currency} precision={2} />}
                />
            }
        />
    );
};

export { SettlementRow };
