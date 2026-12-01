import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getEarlySupporterPromo } from 'helpers/localStorage';
import { useSelfUser } from 'hooks/useSelfUser';

import { Badge } from 'basics/badges';
import { Button } from 'basics/buttons';
import { List, ListRow, RowValue } from 'basics/list';
import { Sheet, StickyActionBar } from 'basics/overlays';
import {
    EarlySupporterHero,
    EarlySupporterTile,
    formatPremiumDate,
    formatPromoCount,
    isPremiumActive,
} from 'components/modals/early-supporter-promo-modal';

import styles from './PremiumRow.module.css';

/**
 * KB USR-039: Settings › Account › Premium while Premium is active (hidden from the expiry date).
 * The row opens a read-only detail: status, the end date, and the user's place in the promo when
 * the promo stored it on this device. From the cached self user, so offline too.
 */
const PremiumRow = () => {
    const { t, i18n } = useTranslation(['settings', 'landing']);
    const user = useSelfUser();
    const [isOpen, setIsOpen] = useState(false);
    const subscriptionUntil = user?.subscriptionUntil ?? null;

    if (user === null || subscriptionUntil === null || !isPremiumActive(subscriptionUntil)) {
        return null;
    }

    const locale = i18n.resolvedLanguage ?? i18n.language;
    const record = getEarlySupporterPromo(user.id);
    const number =
        record?.position !== undefined && record.limit !== undefined
            ? t('premium.numberValue', {
                  position: formatPromoCount(locale, record.position),
                  total: formatPromoCount(locale, record.limit),
              })
            : null;

    return (
        <>
            <ListRow
                as="button"
                leading={<EarlySupporterTile />}
                title={t('premium.title')}
                description={t('premium.rowMeta', {
                    date: formatPremiumDate(locale, subscriptionUntil, 'short'),
                })}
                trailing={<RowValue hasChevron />}
                onClick={() => setIsOpen(true)}
            />
            <Sheet
                open={isOpen}
                onOpenChange={setIsOpen}
                title={t('premium.title')}
                size="form-lg"
                footer={
                    <StickyActionBar
                        primary={
                            <Button variant="primary" onClick={() => setIsOpen(false)}>
                                {t('premium.done')}
                            </Button>
                        }
                    />
                }
            >
                <div className={styles.detail}>
                    <EarlySupporterHero
                        title={t('landing:promo.label')}
                        lines={[t('landing:promo.intro')]}
                    />
                    <List className={styles.list}>
                        <ListRow
                            titleWeight="regular"
                            title={t('premium.status')}
                            trailing={<Badge variant="success">{t('premium.active')}</Badge>}
                        />
                        <ListRow
                            titleWeight="regular"
                            title={t('premium.freeUntil')}
                            trailing={
                                <RowValue>
                                    {formatPremiumDate(locale, subscriptionUntil, 'long')}
                                </RowValue>
                            }
                        />
                        {number !== null && (
                            <ListRow
                                titleWeight="regular"
                                title={t('premium.number')}
                                trailing={<RowValue>{number}</RowValue>}
                            />
                        )}
                    </List>
                </div>
            </Sheet>
        </>
    );
};

export { PremiumRow };
