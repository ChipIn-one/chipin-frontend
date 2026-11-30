import { SearchIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import { SITE_PATHS } from 'helpers/sitePaths';
import { selectIsLoggedIn } from 'store/authSelectors';
import { useAuthStore } from 'store/authStore';

import { Button } from 'basics/buttons';
import { ResultScreen } from 'basics/result-screen';

/** An unknown address (#1011 ResultScreen): one way home, the Dashboard or the site home. */
const Page404 = () => {
    const { t } = useTranslation('errors');
    const isLoggedIn = useAuthStore(selectIsLoggedIn);

    return (
        <ResultScreen
            icon={SearchIcon}
            title={t('page404.title')}
            description={t('page404.subtitle')}
            action={
                <Button variant="primary" fullWidth asChild>
                    {isLoggedIn ? (
                        <Link to={ROUTES.DASHBOARD}>{t('page404.goHome')}</Link>
                    ) : (
                        // The site home is a plain link, never a router navigation (spec 04 §2.1).
                        <a href={SITE_PATHS.home()}>{t('page404.goHome')}</a>
                    )}
                </Button>
            }
        />
    );
};

export { Page404 };
