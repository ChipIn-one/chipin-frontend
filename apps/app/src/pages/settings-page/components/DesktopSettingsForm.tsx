import { type ReactNode, type RefObject, useId, useMemo, useRef } from 'react';
import { Code } from '@radix-ui/themes';
import {
    ArrowUpIcon,
    ExternalLinkIcon,
    type LucideIcon,
    MonitorIcon,
    MoonIcon,
    RefreshCwIcon,
    SunIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ThemeName } from 'api/chipin.types';
import { DEFAULT_EXPENSE_CATEGORY, EXPENSE_CATEGORY_KEYS } from 'constants/category';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { APP_VERSION } from 'constants/version';
import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import {
    isUserTime24H as isTime24H,
    userCurrency,
    userDefaultCategory,
    userLanguage,
    userSaveGroupExpensesToSolo,
    userSimplifyDebts,
    userSkipCategory,
    userSoloModeByDefault,
    userTheme,
} from 'entities/users';
import { updateServiceWorker } from 'helpers/appUpdate';
import { cx } from 'helpers/cx';
import { matchLocale, SUPPORTED_LOCALES } from 'helpers/locale';
import { SITE_PATHS } from 'helpers/sitePaths';
import { detectDeviceTimezone, formatUtcOffset } from 'helpers/time';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useCanAccessSolo, useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';
import { usePwaStore } from 'store/pwaStore';

import { Button } from 'basics/buttons';
import { Field } from 'basics/field';
import { List, RowSwitch } from 'basics/list';
import { SegmentedControl } from 'basics/SegmentedControl';
import { Select, type SelectItem } from 'basics/Select';
import { InstallAppRow } from 'components/install-app';
import { OnlineOnlyGroup } from 'components/online-only';

import styles from './DesktopSettingsForm.module.css';

interface Props {
    isLoading: boolean;
}

interface CardProps {
    title: string;
    children: ReactNode;
    sectionRef?: RefObject<HTMLElement | null>;
}

/** One section card: a title-3 head, then one row per setting under a divider. */
const SettingsCard = ({ title, children, sectionRef }: CardProps) => {
    const titleId = useId();

    return (
        <section
            ref={sectionRef}
            tabIndex={sectionRef ? -1 : undefined}
            className={styles.card}
            aria-labelledby={titleId}
        >
            <div className={styles.head}>
                <h2 id={titleId} className={styles.title}>
                    {title}
                </h2>
            </div>
            {children}
        </section>
    );
};

/** A hint of one or more lines; each line is its own block (the desktop breaks, #1235). */
const HintLines = ({ id, lines }: { id?: string; lines: readonly string[] }) => (
    <span id={id} className={styles.hint}>
        {lines.map(line => (
            <span key={line} className={styles.line}>
                {line}
            </span>
        ))}
    </span>
);

interface ControlRowProps {
    label: string;
    hint: readonly string[];
    children: (ids: { labelId: string; hintId: string }) => ReactNode;
}

/** A row whose control has no native label (a segmented control, a read-only value). */
const ControlRow = ({ label, hint, children }: ControlRowProps) => {
    const labelId = useId();
    const hintId = useId();

    return (
        <div className={cx(styles.row, styles.grid)}>
            <div className={styles.labelColumn}>
                <span id={labelId} className={styles.label}>
                    {label}
                </span>
                <HintLines id={hintId} lines={hint} />
            </div>
            <div className={styles.control}>{children({ labelId, hintId })}</div>
        </div>
    );
};

interface SelectRowProps {
    label: string;
    hint: string;
    items: SelectItem[];
    value: string;
    isDisabled?: boolean;
    onChange: (value: string) => void;
}

/** A select that opens its listbox in place, as the desktop group settings Type (GRP-066). */
const SelectRow = ({ label, hint, items, value, isDisabled = false, onChange }: SelectRowProps) => (
    <div className={styles.row}>
        <Field labelPlacement="side" label={label} hint={hint}>
            {control => (
                <Select
                    id={control.id}
                    aria-describedby={control['aria-describedby']}
                    size="3"
                    triggerClassName={styles.select}
                    items={items}
                    value={value}
                    isDisabled={isDisabled}
                    onChange={onChange}
                />
            )}
        </Field>
    </div>
);

interface SwitchRowProps {
    label: string;
    hint: readonly string[];
    checked: boolean;
    tone?: 'accent' | 'solo';
    isDisabled?: boolean;
    onCheckedChange: (checked: boolean) => void;
}

/**
 * A switch row: the whole row is the label; the hint takes about two thirds of the row and the
 * switch ends where the 360 controls above end (#1235 Settings board).
 */
const SwitchRow = ({
    label,
    hint,
    checked,
    tone,
    isDisabled = false,
    onCheckedChange,
}: SwitchRowProps) => {
    const labelId = useId();
    const hintId = useId();

    return (
        <label className={cx(styles.row, styles.grid, styles.switchRow)}>
            <span className={cx(styles.labelColumn, styles.switchText)}>
                <span id={labelId} className={styles.label}>
                    {label}
                </span>
                <HintLines id={hintId} lines={hint} />
            </span>
            <span className={styles.switchControl}>
                <RowSwitch
                    aria-labelledby={labelId}
                    aria-describedby={hintId}
                    checked={checked}
                    tone={tone}
                    disabled={isDisabled}
                    onCheckedChange={onCheckedChange}
                />
            </span>
        </label>
    );
};

const RegionalCard = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const isUserTime24H = useUserSetting(isTime24H);
    const language = useUserSetting(userLanguage);
    const { updateSelf } = useUpdateSelf();
    // §2.9: a Radix select ignores the card's disabled fieldset, so offline it is disabled here.
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);
    const languageItems = SUPPORTED_LOCALES.map(locale => ({
        value: locale,
        label: <span lang={locale}>{t(`language.options.${locale}`)}</span>,
    }));

    const onLanguageChange = (value: string) => {
        const locale = matchLocale(value);

        if (locale) {
            void updateSelf({ settings: { language: locale } });
        }
    };

    const onTimeFormatChange = (value: string) => {
        if (value === '12h' || value === '24h') {
            void updateSelf({ settings: { timeFormat: value } });
        }
    };

    return (
        <SettingsCard title={t('regional.title')}>
            <SelectRow
                label={t('common:fields.interfaceLanguage')}
                hint={t('desktop.languageHint')}
                items={languageItems}
                value={matchLocale(language) ?? 'en'}
                isDisabled={isLoading || isBlocked}
                onChange={onLanguageChange}
            />
            <ControlRow label={t('regional.autoTimezone')} hint={[t('regional.autoTimezoneHint')]}>
                {/* A read-only value, not a control: its label and hint are the text beside it. */}
                {() => (
                    <span className={styles.readOnly}>
                        {t('regional.timezoneValue', {
                            offset: formatUtcOffset(new Date().getTimezoneOffset()),
                            zone: detectDeviceTimezone(),
                        })}
                    </span>
                )}
            </ControlRow>
            <ControlRow label={t('regional.timeFormatTitle')} hint={[t('desktop.timeFormatHint')]}>
                {({ labelId, hintId }) => (
                    <SegmentedControl
                        fill
                        className={styles.segmented}
                        aria-labelledby={labelId}
                        aria-describedby={hintId}
                        value={isLoading ? '' : isUserTime24H ? '24h' : '12h'}
                        disabled={isLoading}
                        onValueChange={onTimeFormatChange}
                        items={[
                            { value: '12h', label: t('desktop.timeFormatOptions.12h') },
                            { value: '24h', label: t('desktop.timeFormatOptions.24h') },
                        ]}
                    />
                )}
            </ControlRow>
        </SettingsCard>
    );
};

const ExpenseCard = ({ isLoading }: Props) => {
    const { t } = useTranslation(['settings', 'currencies', 'group']);
    const defaultCurrency = useUserSetting(userCurrency);
    const defaultCategory = useUserSetting(userDefaultCategory);
    const skipCategory = useUserSetting(userSkipCategory);
    const simplifyDebts = useUserSetting(userSimplifyDebts);
    const { updateSelf } = useUpdateSelf();
    // §2.9: a Radix select ignores the card's disabled fieldset, so offline it is disabled here.
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();

    const currencyItems = useMemo(() => {
        const codes = Object.keys(currencyRates.rates);
        // The saved currency is always listed, also before the rates load.
        const allCodes = codes.includes(defaultCurrency) ? codes : [defaultCurrency, ...codes];

        return allCodes.map(code => ({
            value: code,
            label: t('currencies:codeWithName', { code, name: t(`currencies:${code}`) }),
        }));
    }, [currencyRates, defaultCurrency, t]);

    // USR-052: the default category is a parent category.
    const categoryItems = EXPENSE_CATEGORY_KEYS.map(key => ({
        value: key,
        label: t(`group:expenses.modal.categories.${key}`),
    }));

    return (
        <SettingsCard title={t('expense.title')}>
            <SelectRow
                label={t('common:fields.defaultCurrency')}
                hint={t('desktop.currencyHint')}
                items={currencyItems}
                value={defaultCurrency}
                isDisabled={isLoading || isBlocked}
                onChange={value => void updateSelf({ settings: { defaultCurrency: value } })}
            />
            <SelectRow
                label={t('expense.defaultCategoryTitle')}
                // While Skip category is on, new expenses are Other: the select shows it, locked.
                hint={skipCategory ? t('desktop.categorySkippedHint') : t('desktop.categoryHint')}
                items={categoryItems}
                value={skipCategory ? DEFAULT_EXPENSE_CATEGORY : defaultCategory}
                isDisabled={isLoading || isBlocked || skipCategory}
                onChange={value => void updateSelf({ settings: { defaultCategory: value } })}
            />
            <SwitchRow
                label={t('expense.skipCategoryTitle')}
                hint={[t('desktop.skipCategoryHint.line1'), t('desktop.skipCategoryHint.line2')]}
                checked={skipCategory}
                isDisabled={isLoading || isBlocked}
                onCheckedChange={isEnabled =>
                    void updateSelf({ settings: { skipCategory: isEnabled } })
                }
            />
            <SwitchRow
                label={t('expense.simplifyDebtsTitle')}
                hint={[
                    t('desktop.simplifyDebtsHint.line1'),
                    t('desktop.simplifyDebtsHint.line2'),
                    t('desktop.simplifyDebtsHint.line3'),
                ]}
                checked={simplifyDebts}
                isDisabled={isLoading || isBlocked}
                onCheckedChange={isEnabled =>
                    void updateSelf({ settings: { simplifyDebts: isEnabled } })
                }
            />
        </SettingsCard>
    );
};

const SoloCard = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const soloModeByDefault = useUserSetting(userSoloModeByDefault);
    const saveGroupExpensesToSolo = useUserSetting(userSaveGroupExpensesToSolo);
    const { updateSelf } = useUpdateSelf();

    return (
        <SettingsCard title={t('solo.title')}>
            <SwitchRow
                label={t('solo.soloModeTitle')}
                hint={[t('solo.soloModeDescription')]}
                tone="solo"
                checked={soloModeByDefault}
                isDisabled={isLoading}
                onCheckedChange={isEnabled =>
                    void updateSelf({ settings: { soloModeByDefault: isEnabled } })
                }
            />
            <SwitchRow
                label={t('solo.saveGroupToSoloTitle')}
                hint={[t('solo.saveGroupToSoloDescription')]}
                tone="solo"
                checked={saveGroupExpensesToSolo}
                isDisabled={isLoading}
                onCheckedChange={isEnabled =>
                    void updateSelf({ settings: { saveGroupExpensesToSolo: isEnabled } })
                }
            />
        </SettingsCard>
    );
};

const ThemeOption = ({ icon: Icon, text }: { icon: LucideIcon; text: string }) => (
    <span className={styles.option}>
        <Icon size={14} aria-hidden />
        {text}
    </span>
);

/**
 * The App version, one element (#1235): the version pill alone; with an update ready the same
 * pill adds "Update available" and the Update button follows it.
 */
const AppVersion = () => {
    const { t } = useTranslation('settings');
    const isSwUpdateAvailable = usePwaStore(s => s.isSwUpdateAvailable);

    return (
        <div className={styles.version}>
            <span
                className={cx(styles.versionPill, isSwUpdateAvailable && styles.versionPillUpdate)}
                role="status"
            >
                <Code className={styles.versionCode}>{APP_VERSION}</Code>
                {isSwUpdateAvailable && (
                    <span className={styles.versionUpdate}>
                        <ArrowUpIcon size={16} aria-hidden />
                        {t('desktop.updateAvailable')}
                    </span>
                )}
            </span>
            {isSwUpdateAvailable && (
                <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<RefreshCwIcon />}
                    onClick={() => void updateServiceWorker(true)}
                >
                    {t('desktop.updateButton')}
                </Button>
            )}
        </div>
    );
};

const AppCard = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const theme = useUserSetting(userTheme);
    const { updateSelf } = useUpdateSelf();
    // KB USR-104: the install row gives the focus to its section as it goes (never to body).
    const sectionRef = useRef<HTMLElement>(null);

    const onThemeChange = (value: string) => {
        void updateSelf({ settings: { theme: value as ThemeName } });
    };

    return (
        <SettingsCard title={t('app.title')} sectionRef={sectionRef}>
            {/* #1133 (KB USR-099): first while ChipIn can be installed here. */}
            <List className={styles.list}>
                <InstallAppRow focusOnHideRef={sectionRef} />
            </List>
            <ControlRow label={t('app.themeTitle')} hint={[t('app.themeDescription')]}>
                {({ labelId, hintId }) => (
                    <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                        <SegmentedControl
                            fill
                            className={styles.segmented}
                            aria-labelledby={labelId}
                            aria-describedby={hintId}
                            value={isLoading ? '' : theme}
                            disabled={isLoading}
                            onValueChange={onThemeChange}
                            items={[
                                {
                                    value: 'dark',
                                    label: (
                                        <ThemeOption
                                            icon={MoonIcon}
                                            text={t('app.themeOptions.dark')}
                                        />
                                    ),
                                },
                                {
                                    value: 'light',
                                    label: (
                                        <ThemeOption
                                            icon={SunIcon}
                                            text={t('app.themeOptions.light')}
                                        />
                                    ),
                                },
                                {
                                    value: 'system',
                                    label: (
                                        <ThemeOption
                                            icon={MonitorIcon}
                                            text={t('app.themeOptions.system')}
                                        />
                                    ),
                                },
                            ]}
                        />
                    </OnlineOnlyGroup>
                )}
            </ControlRow>
            <ControlRow label={t('app.versionTitle')} hint={[t('app.versionDescription')]}>
                {() => <AppVersion />}
            </ControlRow>
        </SettingsCard>
    );
};

const PrivacyCard = () => {
    const { t } = useTranslation('settings');

    return (
        <SettingsCard title={t('security.title')}>
            <ControlRow label={t('desktop.privacyTitle')} hint={[t('desktop.privacyHint')]}>
                {() => (
                    <Button asChild variant="tertiary" size="sm" leadingIcon={<ExternalLinkIcon />}>
                        <a href={SITE_PATHS.privacy()}>{t('desktop.privacyButton')}</a>
                    </Button>
                )}
            </ControlRow>
        </SettingsCard>
    );
};

/**
 * #1235: the desktop (`lg`) Settings content, a form of section cards with each setting's label
 * and hint on the left and its control on the right; every change saves at once (no Save
 * button). Selects open their listbox in place; Time format and Theme are segmented controls;
 * switches end where the 360 controls end. While Skip category is on, Default category shows
 * Other and is disabled. Notifications stay hidden. No field takes the focus on open.
 */
const DesktopSettingsForm = ({ isLoading }: Props) => {
    const canAccessSolo = useCanAccessSolo();

    return (
        <div className={styles.form}>
            <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                <RegionalCard isLoading={isLoading} />
            </OnlineOnlyGroup>
            <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                <ExpenseCard isLoading={isLoading} />
            </OnlineOnlyGroup>
            {canAccessSolo && (
                <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                    <SoloCard isLoading={isLoading} />
                </OnlineOnlyGroup>
            )}
            <AppCard isLoading={isLoading} />
            <PrivacyCard />
        </div>
    );
};

export { DesktopSettingsForm };
