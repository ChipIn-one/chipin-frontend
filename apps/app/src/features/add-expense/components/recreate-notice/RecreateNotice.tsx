import { useTranslation } from 'react-i18next';

import { useExpenseModalStore } from 'store/expenseModalStore';

import { Banner } from 'basics/banner';

/**
 * KB NET-009 (#1140): the new expense opened by "Add as new" says why it is a new one (its expense
 * was deleted by someone else). Nothing renders for any other opening.
 */
export const RecreateNotice = () => {
    const { t } = useTranslation('common');
    const isRecreate = useExpenseModalStore(
        state => state.mode === 'create' && state.recreatedOpId !== null,
    );

    return isRecreate ? <Banner variant="info">{t('outbox.recreateBanner')}</Banner> : null;
};
