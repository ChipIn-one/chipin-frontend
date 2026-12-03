import { Avatar } from '@radix-ui/themes';
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { Money } from 'shared/money';

import { RowAmount } from 'basics/list';
import { Amount } from 'basics/numbers';

import { RecipeRow, type RecipeTargetProps } from './RecipeRow';

interface ExpenseRowOwnProps {
    title: ReactNode;
    /** Secondary line: who paid how much. */
    description?: ReactNode;
    /** The category tile: icon and its colour from `constants/category-ui`. */
    category: { icon: LucideIcon; color: NonNullable<ComponentProps<typeof Avatar>['color']> };
    /**
     * The viewer's share: `lent` (owed to the viewer) or `borrowed`. Without it (the viewer is
     * not in the expense) the row shows the total in text colours.
     */
    share?: { amount: Money; currency: string; direction: 'lent' | 'borrowed' };
    /** The expense total, shown when the viewer has no share. */
    total?: { amount: Money; currency: string };
}

type Props = ExpenseRowOwnProps & RecipeTargetProps;

/** One expense (#1008 recipe): category tile, title, the viewer's share with its words. */
const ExpenseRow = ({ title, description, category, share, total, ...target }: Props) => {
    const { t } = useTranslation('activity');
    const CategoryIcon = category.icon;
    let trailing: ReactNode = null;

    if (share) {
        trailing = (
            <RowAmount
                tone={share.direction === 'lent' ? 'owed' : 'owing'}
                word={t(share.direction === 'lent' ? 'event.youLent' : 'event.youBorrowed')}
                amount={<Amount money={share.amount} tokenCode={share.currency} precision={2} />}
            />
        );
    } else if (total) {
        trailing = (
            <RowAmount
                tone="neutral"
                amount={<Amount money={total.amount} tokenCode={total.currency} precision={2} />}
            />
        );
    }

    return (
        <RecipeRow
            {...target}
            leading={
                <Avatar
                    size="3"
                    radius="medium"
                    variant="soft"
                    color={category.color}
                    fallback={<CategoryIcon size={20} aria-hidden="true" />}
                />
            }
            title={title}
            description={description}
            trailing={trailing}
        />
    );
};

export { ExpenseRow };
