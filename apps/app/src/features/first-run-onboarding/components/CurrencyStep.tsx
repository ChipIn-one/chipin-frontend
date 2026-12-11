import { type ReactNode, useId, useMemo, useState } from 'react';
// The #763 welcome scene (3-cast): docs/design-system/illustrations.md. Inline (svgr) so its
// `--cp-*` roles switch with the theme; `viewBox` 240 x 180.
import WelcomeArt from '@chipin/tokens/assets/illustrations/illus-cast-welcome.svg?react';
import { InfoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import type { SelfUser } from 'entities/users';
import { cx } from 'helpers/cx';
import { suggestCurrency } from 'helpers/suggestCurrency';
import { useIsDesktop } from 'hooks/common';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useUpdateSelfSettings } from 'hooks/useUserMutations';

import { Button } from 'basics/buttons';
import { List, ListRow, RowValue, SectionHeader } from 'basics/list';
import { CurrencyCombobox } from 'components/CurrencyCombobox';
import { ModeLogotype } from 'components/mode-logotype';
import { OnlineOnly } from 'components/online-only';

import styles from './FirstRun.module.css';

/** p140-Phone a: the welcome scene, 248 x 186 on a phone; p140-Desktop a: 200 x 150 in the card. */
const PHONE_ART = { width: 248, height: 186 } as const;
const DESKTOP_ART = { width: 200, height: 150 } as const;

/** The first word of the display name ("Welcome, Alex"); none for an empty name. */
const firstName = (displayName: string): string => displayName.trim().split(/\s+/)[0] ?? '';

interface Props {
    user: SelfUser;
    /** Called once the server confirmed the default currency (KB USR-114). */
    onSaved: () => void;
}

type SaveState = 'idle' | 'saving' | 'failed';

/**
 * KB USR-111..USR-114 (#140, p140-Phone a and b, p140-Desktop a): step 1 of the first-run
 * onboarding, the default currency only. The suggested currency (USR-113) is preselected, so one
 * tap on the one primary, Continue, confirms it; there is no Skip. The row opens the currency
 * picker: the suggestion first, then every supported currency; a manual pick replaces the
 * selection and no later suggestion replaces it. Nothing focuses a text field on open (invariant
 * 22): the picker's search gets the focus only on a tap. Continue sends one settings update with
 * only the default currency; a failure keeps the step and the selection and offers Retry. It needs
 * the network (NET-006): while it is unusable, Continue is unavailable with "An internet connection
 * is required".
 */
const CurrencyStep = ({ user, onSaved }: Props) => {
    const { t } = useTranslation(['dashboard', 'currencies', 'common']);
    const isDesktop = useIsDesktop();
    const ratesQuery = useCurrencyRatesQuery();
    const rates = ratesQuery.data ?? EMPTY_CURRENCY_RATES;
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);
    const { updateSettings } = useUpdateSelfSettings();
    const [picked, setPicked] = useState<string | null>(null);
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const titleId = useId();
    const labelId = useId();
    const savedCurrency = user.settings.defaultCurrency;
    const suggested = useMemo(
        () =>
            suggestCurrency({
                savedCurrency,
                supportedCurrencies: Object.keys(rates.rates),
            }),
        [rates, savedCurrency],
    );
    // The supported list comes with the rates; until they load the suggestion is not final.
    const isSuggestionLoading = ratesQuery.isPending && picked === null;
    const value = picked ?? suggested;
    const name = firstName(user.displayName);
    const isSaving = saveState === 'saving';
    const isFailed = saveState === 'failed';

    const save = () => {
        setSaveState('saving');
        updateSettings({ defaultCurrency: value }).then(
            () => {
                onSaved();
            },
            () => {
                setSaveState('failed');
            },
        );
    };

    const art = (
        <div className={styles.art}>
            <WelcomeArt
                {...(isDesktop ? DESKTOP_ART : PHONE_ART)}
                aria-hidden="true"
                focusable="false"
                data-testid="first-run-welcome-scene"
            />
        </div>
    );
    const content: ReactNode = (
        <>
            {art}
            <div className={styles.head}>
                <h1 id={titleId} className={styles.title}>
                    {name
                        ? t('dashboard:firstRun.currency.title', { name })
                        : t('dashboard:firstRun.currency.titleNoName')}
                </h1>
                <p className={styles.lead}>{t('dashboard:firstRun.currency.lead')}</p>
            </div>
            <section aria-labelledby={labelId}>
                <SectionHeader
                    id={labelId}
                    as="h2"
                    title={t('dashboard:firstRun.currency.label')}
                />
                <List>
                    <CurrencyCombobox
                        value={value}
                        suggested={suggested}
                        onChange={currency => {
                            setPicked(currency);
                        }}
                        label={t('dashboard:firstRun.currency.label')}
                        trigger={
                            <ListRow
                                as="button"
                                height="double"
                                disabled={isSuggestionLoading || isSaving}
                                aria-busy={isSuggestionLoading || undefined}
                                leading={
                                    <span className={styles.badge} aria-hidden="true">
                                        {value}
                                    </span>
                                }
                                title={t(`currencies:${value}`, { defaultValue: value })}
                                description={t('dashboard:firstRun.currency.meta')}
                                trailing={
                                    <RowValue hasChevron>
                                        {t('dashboard:firstRun.currency.change')}
                                    </RowValue>
                                }
                            />
                        }
                    />
                </List>
            </section>
            <p className={styles.hint}>
                <InfoIcon size={16} aria-hidden="true" />
                <span>
                    {picked === null
                        ? t('dashboard:firstRun.currency.hintSuggested')
                        : t('dashboard:firstRun.currency.hintPicked')}
                </span>
            </p>
            {isFailed && (
                <p className={styles.error} role="alert">
                    {t('dashboard:firstRun.currency.failed')}
                </p>
            )}
        </>
    );
    const primary = (
        <OnlineOnly action={ONLINE_ONLY_ACTIONS.userSettings} isFullWidth>
            <Button
                variant="primary"
                fullWidth
                loading={isSaving}
                disabled={isSuggestionLoading}
                onClick={save}
            >
                {isFailed
                    ? t('dashboard:firstRun.currency.retry')
                    : t('dashboard:firstRun.currency.continue')}
            </Button>
        </OnlineOnly>
    );
    const caption = (
        <p className={styles.caption}>
            {isBlocked ? t('common:outbox.onlineRequired') : t('dashboard:firstRun.currency.next')}
        </p>
    );

    if (isDesktop) {
        return (
            <div className={styles.screen} data-testid="first-run-currency">
                <div className={styles.desktopTop}>
                    <ModeLogotype isSoloMode={false} isModeBadgeVisible={false} />
                </div>
                <section className={styles.desktopCard} aria-labelledby={titleId}>
                    {content}
                    {primary}
                    {caption}
                </section>
            </div>
        );
    }

    return (
        <div className={styles.screen} data-testid="first-run-currency">
            <div className={cx(styles.topBar, styles.topBarCentered)}>
                <ModeLogotype isSoloMode={false} isModeBadgeVisible={false} />
            </div>
            <section className={styles.body} aria-labelledby={titleId}>
                {content}
            </section>
            <div className={styles.actions}>
                {primary}
                {caption}
            </div>
        </div>
    );
};

export { CurrencyStep };
