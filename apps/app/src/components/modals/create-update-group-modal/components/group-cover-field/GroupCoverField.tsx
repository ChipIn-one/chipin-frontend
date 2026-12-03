import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { GroupType } from 'entities/groups';
import { useRequiresOnline } from 'hooks/useRequiresOnline';

import { PhotoField } from 'basics/field';
import { DefaultGroupCover, GROUP_TYPE_KEYS } from 'components/group-type-picker';

import styles from './GroupCoverField.module.css';

interface Props {
    /** The picked file's preview, else the saved cover; none: the empty field. */
    coverUrl?: string | null;
    /**
     * GRP-019: the type whose default cover fills the empty field, with a caption under it; none:
     * the plain empty field. Display only: nothing is sent for it, and a cover always wins.
     */
    defaultCoverType?: GroupType;
    isSaving: boolean;
    isUploadingCover: boolean;
    uploadProgress: number;
    /** The upload failed: shown in the field, Try again runs `onRetryUpload`. */
    uploadError?: string;
    onRetryUpload?: () => void;
    /** A checked file, or `null` when a pick failed the check (the earlier pick is dropped). */
    onFileSelect: (file: File | null) => void;
    /** Shown only while a picked file can be dropped (there is no API to delete a saved cover). */
    onRemove?: () => void;
}

/**
 * The group cover at the top of New group and Edit group (#1009, Comp-Overlays "PhotoField"):
 * empty, uploaded (Change, Remove), uploading (percent) and error. Without a cover it shows the
 * picked type's default cover (GRP-019). A cover upload is never done
 * offline (§2.9, NET-006): blocked, the controls stay focusable but `aria-disabled`, described by
 * the visible note that says why (as `<OnlineOnly>` keeps a blocked action focusable).
 */
const GroupCoverField = ({
    coverUrl,
    defaultCoverType,
    isSaving,
    isUploadingCover,
    uploadProgress,
    uploadError,
    onRetryUpload,
    onFileSelect,
    onRemove,
}: Props) => {
    const { t } = useTranslation('group');
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupCover);
    const offlineNoteId = useId();
    const defaultCaptionId = useId();
    const shownDefaultType = coverUrl ? undefined : defaultCoverType;

    return (
        <div
            className={styles.root}
            data-online-only={isBlocked ? ONLINE_ONLY_ACTIONS.groupCover : undefined}
        >
            <PhotoField
                label={t('modal.cover.label')}
                previewUrl={coverUrl}
                previewAlt={t('modal.cover.previewLabel')}
                emptyArtDescriptionId={defaultCaptionId}
                emptyArt={
                    shownDefaultType === undefined ? undefined : (
                        <DefaultGroupCover type={shownDefaultType} />
                    )
                }
                isUploading={isUploadingCover}
                progress={uploadProgress}
                error={uploadError}
                onRetry={onRetryUpload}
                isDisabled={isSaving}
                unavailableReasonId={isBlocked ? offlineNoteId : undefined}
                onFileSelect={onFileSelect}
                onRemove={onRemove}
            />
            {shownDefaultType !== undefined && (
                <p id={defaultCaptionId} className={styles.caption}>
                    {t('modal.cover.defaultCaption', {
                        type: t(`types.${GROUP_TYPE_KEYS[shownDefaultType]}`),
                    })}
                </p>
            )}
            {isBlocked && (
                <p id={offlineNoteId} className={styles.offlineNote}>
                    {t('common:outbox.onlineRequired')}
                </p>
            )}
        </div>
    );
};

export { GroupCoverField };
