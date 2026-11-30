import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import {
    userCurrency,
    userDefaultCategory,
    userSimplifyDebts,
    userSkipCategory,
} from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { List, ListRow, ListRowSkeleton, ListSection, RowSwitch, SectionHeader } from 'basics/list';
import { CurrencySelect } from 'components/CurrencySelect';
import { CategorySearchSelect } from 'components/search-select';

interface Props {
    isLoading: boolean;
}

const ExpensePreferencesSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const defaultCurrency = useUserSetting(userCurrency);
    const defaultCategory = useUserSetting(userDefaultCategory);
    const skipCategory = useUserSetting(userSkipCategory);
    const simplifyDebts = useUserSetting(userSimplifyDebts);
    const { updateSelf } = useUpdateSelf();

    const onDefaultCurrencyChange = (value: string) => {
        void updateSelf({ settings: { defaultCurrency: value } });
    };

    const onDefaultCategoryChange = (value: string) => {
        void updateSelf({ settings: { defaultCategory: value } });
    };

    const onSkipCategoryChange = (isEnabled: boolean) => {
        void updateSelf({ settings: { skipCategory: isEnabled } });
    };

    const onSimplifyDebtsChange = (isEnabled: boolean) => {
        void updateSelf({ settings: { simplifyDebts: isEnabled } });
    };

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('expense.title')} />
            <List>
                {isLoading ? (
                    <>
                        <ListRowSkeleton hasLeading={false} hasDescription={false} />
                        <ListRowSkeleton hasLeading={false} hasDescription={false} />
                        <ListRowSkeleton hasLeading={false} />
                        <ListRowSkeleton hasLeading={false} />
                    </>
                ) : (
                    <>
                        <CurrencySelect
                            currency={defaultCurrency}
                            label={t('common:fields.defaultCurrency')}
                            onChange={onDefaultCurrencyChange}
                        />
                        <CategorySearchSelect
                            value={defaultCategory}
                            label={t('expense.defaultCategoryTitle')}
                            isDisabled={skipCategory}
                            onChange={onDefaultCategoryChange}
                        />
                        <ListRow
                            as="label"
                            titleWeight="regular"
                            title={t('expense.skipCategoryTitle')}
                            description={t('expense.skipCategoryDescription')}
                            trailing={
                                <RowSwitch
                                    checked={skipCategory}
                                    onCheckedChange={onSkipCategoryChange}
                                />
                            }
                        />
                        <ListRow
                            as="label"
                            titleWeight="regular"
                            title={t('expense.simplifyDebtsTitle')}
                            description={t('expense.simplifyDebtsDescription')}
                            trailing={
                                <RowSwitch
                                    checked={simplifyDebts}
                                    onCheckedChange={onSimplifyDebtsChange}
                                />
                            }
                        />
                    </>
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('expense.description')}
                </Text>
            </Box>
        </ListSection>
    );
};

export { ExpensePreferencesSection };
