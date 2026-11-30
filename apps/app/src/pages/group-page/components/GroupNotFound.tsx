import { UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ROUTES } from 'constants/routes';

import { Button } from 'basics/buttons';
import { ResultScreen } from 'basics/result-screen';

// GRP-017: a missing group id, or a group the user may not read (403/404): a not-found heading, a
// short explanation and one way back to the dashboard (#1011 ResultScreen).
const GroupNotFound = () => {
    const { t } = useTranslation(['group', 'common']);

    return (
        <ResultScreen
            icon={UsersIcon}
            title={t('group:page.notFoundTitle')}
            description={t('group:page.notFoundDescription')}
            action={
                <Button variant="primary" fullWidth asChild>
                    <Link to={ROUTES.DASHBOARD}>{t('common:buttons.goToDashboard')}</Link>
                </Button>
            }
        />
    );
};

export { GroupNotFound };
