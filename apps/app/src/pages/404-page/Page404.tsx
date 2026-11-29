import { Button } from '@radix-ui/themes';
import { SearchIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import { SITE_PATHS } from 'helpers/sitePaths';
import { selectIsLoggedIn } from 'store/authSelectors';
import { useAuthStore } from 'store/authStore';

import { ResultScreen } from 'basics/result-screen';
import { NavButton } from 'components/NavButton';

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
                isLoggedIn ? (
                    <NavButton to={ROUTES.DASHBOARD} size="4" variant="solid">
                        {t('page404.goHome')}
                    </NavButton>
                ) : (
                    // The site home is a plain link, never a router navigation (spec 04 §2.1).
                    <Button asChild size="4" variant="solid">
                        <a href={SITE_PATHS.home()}>{t('page404.goHome')}</a>
                    </Button>
                )
            }
        />
    );
};

export { Page404 };
