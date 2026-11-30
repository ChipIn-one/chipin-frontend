import { MoonIcon, SunIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { selectResolvedAppearance, selectSetPreference, useAppearanceStore } from 'store/ui-prefs';

import { IconButton } from 'basics/buttons';

const ThemeSwitcherDev = () => {
    const resolved = useAppearanceStore(selectResolvedAppearance);
    const setPreference = useAppearanceStore(selectSetPreference);
    const { t } = useTranslation();
    const isDark = resolved === 'dark';

    const icon = isDark ? <SunIcon /> : <MoonIcon />;
    const themeSwitchLabel = isDark
        ? t('header.switchToLightTheme')
        : t('header.switchToDarkTheme');

    return (
        <IconButton
            variant="neutral-soft"
            aria-label={themeSwitchLabel}
            onClick={() => setPreference(isDark ? 'light' : 'dark')}
        >
            {icon}
        </IconButton>
    );
};

export { ThemeSwitcherDev };
