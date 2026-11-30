import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useRequiresOnline } from 'hooks/useRequiresOnline';

import { PhotoField } from 'basics/field';

import styles from './GroupCoverField.module.css';

interface Props {
    /** The picked file's preview, else the saved cover; none: the empty field. */
    coverUrl?: string | null;
    isSaving: boolean;
    isUploadingCover: boolean;
    uploadProgress: number;
    onFileSelect: (file: File) => void;
    /** Shown only while a picked file can be dropped (there is no API to delete a saved cover). */
    onRemove?: () => void;
}

/**
 * The group cover at the top of New group and Edit group (#1009, Comp-Overlays "PhotoField"):
 * empty, uploaded (Change, Remove), uploading (percent) and error. A cover upload is never done
 * offline (§2.9, NET-006): blocked, the field is disabled and says why.
 */
const GroupCoverField = ({
    coverUrl,
    isSaving,
    isUploadingCover,
    uploadProgress,
    onFileSelect,
    onRemove,
}: Props) => {
    const { t } = useTranslation('group');
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupCover);

    return (
        <div
            className={styles.root}
            data-online-only={isBlocked ? ONLINE_ONLY_ACTIONS.groupCover : undefined}
        >
            <PhotoField
                label={t('modal.cover.label')}
                previewUrl={coverUrl}
                previewAlt={t('modal.cover.previewLabel')}
                isUploading={isUploadingCover}
                progress={uploadProgress}
                isDisabled={isSaving || isBlocked}
                onFileSelect={onFileSelect}
                onRemove={onRemove}
            />
            {isBlocked && <p className={styles.offlineNote}>{t('common:outbox.onlineRequired')}</p>}
        </div>
    );
};

export { GroupCoverField };
