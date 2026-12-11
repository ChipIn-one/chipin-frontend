import { UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useJoinInviteLink } from 'hooks/useJoinInviteLink';

import { GROUP_TYPE_KEYS } from 'components/group-type-picker';
import { GroupJoinCover } from 'components/invite/GroupJoinCover';
import { InviteJoinConfirmation } from 'components/invite/InviteJoinConfirmation';

import styles from './GroupJoinPage.module.css';

const META_ICON_SIZE = 16;

/**
 * #1289 (o1180 board h): the group JoinScreen. The signed-in preview names the group, shows its
 * cover and member count; a member already in the group is taken to it. The type joins the meta
 * line once chipin-backend#327 returns it (`preview.type`, Q7); no member avatars (Q3).
 */
const GroupJoinPage = () => {
    const { t } = useTranslation('group');
    const { status, errorMessage, confirm, cancel, preview, isPreviewLoading } =
        useJoinInviteLink();

    const meta = preview ? (
        <span className={styles.meta}>
            {preview.type === null ? null : (
                <>
                    <span>{t(`types.${GROUP_TYPE_KEYS[preview.type]}`)}</span>
                    <span aria-hidden="true">·</span>
                </>
            )}
            <span className={styles.metaItem}>
                <UsersIcon size={META_ICON_SIZE} aria-hidden="true" />
                {t('join.members', { count: preview.memberCount })}
            </span>
        </span>
    ) : undefined;

    return (
        <InviteJoinConfirmation
            variant="group"
            group={{
                renderCover: placement => (
                    <GroupJoinCover
                        coverUrl={preview?.coverUrl ?? null}
                        type={preview?.type ?? null}
                        placement={placement}
                    />
                ),
                meta,
                isLoading: isPreviewLoading,
            }}
            status={status}
            errorMessage={errorMessage}
            title={preview ? t('join.title', { groupName: preview.name }) : t('join.titleUnknown')}
            description={t('join.description')}
            confirmLabel={t('join.confirm')}
            cancelLabel={t('join.cancel')}
            retryLabel={t('join.retry')}
            invalidTitle={t('join.invalidTitle')}
            invalidDescription={t('join.invalidDescription')}
            goHomeLabel={t('join.goHome')}
            onConfirm={confirm}
            onCancel={cancel}
        />
    );
};

export { GroupJoinPage };
