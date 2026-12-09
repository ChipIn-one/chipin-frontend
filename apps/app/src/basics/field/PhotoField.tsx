import {
    type ChangeEvent,
    type CSSProperties,
    type MouseEvent,
    type ReactNode,
    useId,
    useRef,
    useState,
} from 'react';
import { CameraIcon, CircleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GROUP_COVER_RATIO } from 'constants/groupCover';
import {
    IMAGE_FILE_ACCEPT,
    IMAGE_MAX_FILE_SIZE_BYTES,
    type ImageFileValidationError,
    validateImageFile,
} from 'helpers/imageFile';

import { Button } from 'basics/buttons';
import { Image } from 'basics/Image';
import { ProgressBar } from 'basics/progress-bar/ProgressBar';

import fieldStyles from './Field.module.css';
import styles from './PhotoField.module.css';

/** The upload limit in MB for the texts, from the one limit of `helpers/imageFile`. */
const MAX_FILE_SIZE_MB = IMAGE_MAX_FILE_SIZE_BYTES / (1024 * 1024);

interface PhotoFieldProps {
    /** The visible label above the box ("Group cover"). */
    label: ReactNode;
    /**
     * The label is read by assistive technology only: a form that shows it beside the field
     * (GRP-066, the desktop group settings).
     */
    isLabelHidden?: boolean;
    /**
     * The id of a text that also describes the field (a form's hint beside it, GRP-066): on the
     * empty box's picker and on Change.
     */
    describedBy?: string;
    /** The current photo; none: the empty box with "Add photo". */
    previewUrl?: string | null;
    /**
     * Decorative art for the empty box (a group type's default cover, GRP-019): it fills the box
     * and "Add photo" sits over it on a card pill. Shown only while there is no `previewUrl`.
     */
    emptyArt?: ReactNode;
    /**
     * The id of the text that says what `emptyArt` is (the default cover caption): it joins the
     * picker's description while the art shows; ignored without art.
     */
    emptyArtDescriptionId?: string;
    /** The translated alternative text of the preview. */
    previewAlt: string;
    /** The upload runs: the preview dims and the progress shows. */
    isUploading?: boolean;
    /** Upload progress, 0-100. */
    progress?: number;
    /** An error from outside the file check (the upload failed). */
    error?: ReactNode;
    /** Re-runs what failed for an outside `error` (the upload); without it Try again opens the picker. */
    onRetry?: () => void;
    isDisabled?: boolean;
    /**
     * The id of the text that says why the field is unavailable (offline, NET-006). Set: the
     * controls stay focusable and named, `aria-disabled` and described by that text, and do nothing.
     */
    unavailableReasonId?: string;
    /** Box ratio; the group cover ratio by default (16:7). */
    ratio?: number;
    /**
     * A file that passed the type and size check (JPEG, PNG or WebP up to 5 MB, `helpers/imageFile`);
     * `null` when a picked file failed it, so an earlier pick is dropped and never saved.
     */
    onFileSelect: (file: File | null) => void;
    /** Shows Remove under the preview. */
    onRemove?: () => void;
}

/** A failed file check and the preview it belongs to (`undefined`: the one the rejection leads to). */
interface FileErrorState {
    code: ImageFileValidationError;
    previewUrl: string | null | undefined;
}

/** Photo picker field (group cover): empty, uploaded (Change, Remove), uploading, error. */
const PhotoField = ({
    label,
    isLabelHidden = false,
    describedBy,
    previewUrl,
    previewAlt,
    emptyArt,
    emptyArtDescriptionId,
    isUploading = false,
    progress = 0,
    error,
    onRetry,
    isDisabled = false,
    unavailableReasonId,
    ratio = GROUP_COVER_RATIO,
    onFileSelect,
    onRemove,
}: PhotoFieldProps) => {
    const { t } = useTranslation('common');
    const id = useId();
    const labelId = `${id}-label`;
    const addId = `${id}-add`;
    const hintId = `${id}-hint`;
    const errorId = `${id}-error`;
    const inputRef = useRef<HTMLInputElement>(null);
    const [fileError, setFileError] = useState<FileErrorState | null>(null);
    const currentPreviewUrl = previewUrl ?? null;

    // The file error belongs to the preview the rejection led to (the pick is dropped in the same
    // update); once the preview changes again (a new pick, Remove, the saved cover) it is stale.
    if (fileError && fileError.previewUrl === undefined) {
        setFileError({ ...fileError, previewUrl: currentPreviewUrl });
    } else if (fileError && fileError.previewUrl !== currentPreviewUrl) {
        setFileError(null);
    }
    const fileErrorCode =
        fileError &&
        (fileError.previewUrl === undefined || fileError.previewUrl === currentPreviewUrl)
            ? fileError.code
            : null;
    const errorMessage = fileErrorCode
        ? t(`field.photo.errors.${fileErrorCode}`, { size: MAX_FILE_SIZE_MB })
        : error;
    const hasError = Boolean(errorMessage);
    const isLocked = isDisabled || isUploading;
    // Unavailable (offline): focusable and described, but every action is a no-op.
    const isUnavailable = Boolean(unavailableReasonId);
    const unavailableProps = isUnavailable
        ? ({ 'aria-disabled': true, 'aria-describedby': unavailableReasonId } as const)
        : {};
    // The ratio constant reaches the module as a local custom property.
    const ratioStyle: CSSProperties & Record<'--_photo-ratio', string> = {
        '--_photo-ratio': String(ratio),
    };

    const onChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        // Clear it so picking the same file again fires a change.
        event.target.value = '';

        if (!file) {
            return;
        }
        if (isUnavailable) {
            return;
        }
        const validationError = validateImageFile(file);

        setFileError(validationError ? { code: validationError, previewUrl: undefined } : null);
        onFileSelect(validationError ? null : file);
    };

    const openPicker = () => {
        if (!isUnavailable) {
            inputRef.current?.click();
        }
    };

    const onRemoveClick = () => {
        if (isUnavailable || !onRemove) {
            return;
        }
        setFileError(null);
        onRemove();
    };

    // An outside error (the upload) retries its own action; a file error picks another file.
    const onRetryClick = () => {
        if (isUnavailable) {
            return;
        }
        if (!fileErrorCode && onRetry) {
            onRetry();
            return;
        }
        openPicker();
    };

    // Unavailable: the input stays focusable, but activating it opens no file dialog.
    const onInputClick = (event: MouseEvent<HTMLInputElement>) => {
        if (isUnavailable) {
            event.preventDefault();
        }
    };

    const addControl = (
        <>
            <span className={styles.cameraTile} aria-hidden>
                <CameraIcon className={styles.cameraIcon} />
            </span>
            <span id={addId}>{t('field.photo.add')}</span>
            <span id={hintId} className={styles.caption}>
                {t('field.photo.hint', { size: MAX_FILE_SIZE_MB })}
            </span>
        </>
    );
    const hasEmptyArt = emptyArt !== undefined && emptyArt !== null && emptyArt !== false;

    const fileInputProps = {
        ref: inputRef,
        type: 'file',
        accept: IMAGE_FILE_ACCEPT,
        disabled: isLocked,
        onChange,
        onClick: onInputClick,
    } as const;

    return (
        <div className={styles.root}>
            <span
                id={labelId}
                className={isLabelHidden ? fieldStyles.labelHidden : fieldStyles.label}
            >
                {label}
            </span>

            {previewUrl ? (
                <>
                    <div
                        className={`${styles.box} ${styles.preview}`}
                        style={ratioStyle}
                        data-busy={isUploading || undefined}
                    >
                        <Image
                            className={styles.image}
                            src={previewUrl}
                            alt={previewAlt}
                            width="100%"
                            height="100%"
                        />
                    </div>
                    <input
                        {...fileInputProps}
                        className={styles.hiddenInput}
                        aria-labelledby={labelId}
                        tabIndex={-1}
                    />
                    {!isUploading && (
                        <div className={styles.actions}>
                            <Button
                                {...unavailableProps}
                                aria-describedby={
                                    [unavailableReasonId, describedBy].filter(Boolean).join(' ') ||
                                    undefined
                                }
                                variant="secondary"
                                disabled={isDisabled}
                                onClick={openPicker}
                            >
                                {t('field.photo.change')}
                            </Button>
                            {onRemove && (
                                <Button
                                    {...unavailableProps}
                                    variant="secondary"
                                    disabled={isDisabled}
                                    onClick={onRemoveClick}
                                >
                                    {t('field.photo.remove')}
                                </Button>
                            )}
                        </div>
                    )}
                </>
            ) : (
                <label
                    className={`${styles.box} ${styles.empty}`}
                    style={ratioStyle}
                    data-invalid={hasError || undefined}
                    data-disabled={isLocked || isUnavailable || undefined}
                    data-art={hasEmptyArt || undefined}
                >
                    <input
                        {...fileInputProps}
                        className={styles.fileInput}
                        aria-labelledby={`${labelId} ${addId}`}
                        aria-describedby={
                            [
                                unavailableReasonId,
                                describedBy,
                                hasError ? errorId : hintId,
                                hasEmptyArt ? emptyArtDescriptionId : undefined,
                            ]
                                .filter(Boolean)
                                .join(' ') || undefined
                        }
                        aria-invalid={hasError || undefined}
                        aria-disabled={isUnavailable || undefined}
                    />
                    {hasEmptyArt ? (
                        <>
                            <span className={styles.emptyArt} aria-hidden>
                                {emptyArt}
                            </span>
                            <span className={styles.addPill}>{addControl}</span>
                        </>
                    ) : (
                        addControl
                    )}
                </label>
            )}

            {isUploading && (
                <div className={styles.progress}>
                    <div className={styles.progressRow}>
                        <span className={styles.progressTitle}>{t('field.photo.uploading')}</span>
                        <span>{t('field.photo.progress', { progress })}</span>
                    </div>
                    <ProgressBar
                        value={progress}
                        size="2"
                        aria-label={t('field.photo.progressLabel')}
                    />
                </div>
            )}

            {hasError && !isUploading && (
                <div className={styles.errorRow}>
                    <div role="alert">
                        <span id={errorId} className={fieldStyles.error}>
                            <CircleAlertIcon className={fieldStyles.errorIcon} aria-hidden />
                            <span>{errorMessage}</span>
                        </span>
                    </div>
                    <Button
                        {...unavailableProps}
                        variant="tertiary"
                        size="sm"
                        disabled={isDisabled}
                        onClick={onRetryClick}
                    >
                        {t('field.photo.retry')}
                    </Button>
                </div>
            )}
        </div>
    );
};

export { PhotoField, type PhotoFieldProps };
