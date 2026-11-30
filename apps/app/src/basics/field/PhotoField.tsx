import {
    type ChangeEvent,
    type CSSProperties,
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
    /** The current photo; none: the empty box with "Add photo". */
    previewUrl?: string | null;
    /** The translated alternative text of the preview. */
    previewAlt: string;
    /** The upload runs: the preview dims and the progress shows. */
    isUploading?: boolean;
    /** Upload progress, 0-100. */
    progress?: number;
    /** An error from outside the file check (the upload failed). */
    error?: ReactNode;
    isDisabled?: boolean;
    /** Box ratio; the group cover ratio by default (16:7). */
    ratio?: number;
    /** A file that passed the type and size check (JPEG, PNG or WebP up to 5 MB, `helpers/imageFile`). */
    onFileSelect: (file: File) => void;
    /** Shows Remove under the preview. */
    onRemove?: () => void;
}

/** Photo picker field (group cover): empty, uploaded (Change, Remove), uploading, error. */
const PhotoField = ({
    label,
    previewUrl,
    previewAlt,
    isUploading = false,
    progress = 0,
    error,
    isDisabled = false,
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
    const [fileError, setFileError] = useState<ImageFileValidationError | null>(null);
    const errorMessage = fileError
        ? t(`field.photo.errors.${fileError}`, { size: MAX_FILE_SIZE_MB })
        : error;
    const hasError = Boolean(errorMessage);
    const isLocked = isDisabled || isUploading;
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
        const validationError = validateImageFile(file);

        setFileError(validationError);

        if (!validationError) {
            onFileSelect(file);
        }
    };

    const openPicker = () => inputRef.current?.click();

    const fileInputProps = {
        ref: inputRef,
        type: 'file',
        accept: IMAGE_FILE_ACCEPT,
        disabled: isLocked,
        onChange,
    } as const;

    return (
        <div className={styles.root}>
            <span id={labelId} className={fieldStyles.label}>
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
                            <Button variant="secondary" disabled={isDisabled} onClick={openPicker}>
                                {t('field.photo.change')}
                            </Button>
                            {onRemove && (
                                <Button
                                    variant="secondary"
                                    disabled={isDisabled}
                                    onClick={onRemove}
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
                    data-disabled={isLocked || undefined}
                >
                    <input
                        {...fileInputProps}
                        className={styles.fileInput}
                        aria-labelledby={`${labelId} ${addId}`}
                        aria-describedby={hasError ? errorId : hintId}
                        aria-invalid={hasError || undefined}
                    />
                    <span className={styles.cameraTile} aria-hidden>
                        <CameraIcon className={styles.cameraIcon} />
                    </span>
                    <span id={addId}>{t('field.photo.add')}</span>
                    <span id={hintId} className={styles.caption}>
                        {t('field.photo.hint', { size: MAX_FILE_SIZE_MB })}
                    </span>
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
                    <Button variant="tertiary" size="sm" disabled={isDisabled} onClick={openPicker}>
                        {t('field.photo.retry')}
                    </Button>
                </div>
            )}
        </div>
    );
};

export { PhotoField, type PhotoFieldProps };
