import { isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Box, Flex, Text } from '@radix-ui/themes';
import { CameraIcon, ImageIcon, ImageUpIcon } from 'lucide-react';
import type { ChangeEvent, DragEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
    IMAGE_FILE_ACCEPT,
    type ImageFileValidationError,
    validateImageFile,
} from 'helpers/imageFile';
import { toast } from 'helpers/toast';
import { useSelfUser } from 'hooks/useSelfUser';
import { useUploadAvatar } from 'hooks/useUserMutations';

import { Avatar as ProfileAvatar } from 'basics/avatar';
import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { List, ListRow } from 'basics/list';
import { Sheet, StickyActionBar } from 'basics/overlays';
import { ProgressBar } from 'basics/progress-bar/ProgressBar';

import styles from './UserAvatarModal.module.css';

interface Props {
    children: ReactNode;
}

/**
 * `actions`: the "Profile photo" action sheet (i470 A2): Take photo, Choose from library.
 * `upload`: the chosen file's preview and Upload, as before (#1291).
 */
type Step = 'actions' | 'upload';

const UserAvatarModal = ({ children }: Props) => {
    const { t } = useTranslation('settings');
    const user = useSelfUser();
    const { uploadAvatar, isPending: isUploading } = useUploadAvatar();
    const pickerHintId = useId();
    const [isOpened, setIsOpened] = useState(false);
    const [step, setStep] = useState<Step>('actions');
    const titleRef = useRef<HTMLHeadingElement>(null);
    const previousStepRef = useRef<Step>('actions');
    const [selectedFile, setSelectedFile] = useState<File>();
    const [previewUrl, setPreviewUrl] = useState<string>();
    const previewUrlRef = useRef<string | undefined>(undefined);
    const [validationError, setValidationError] = useState<ImageFileValidationError | null>(null);
    const [uploadProgress, setUploadProgress] = useState(0);

    useEffect(() => {
        return () => {
            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
            }
        };
    }, []);

    const onResetUploadDraft = () => {
        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = undefined;
        }

        setSelectedFile(undefined);
        setPreviewUrl(undefined);
        setValidationError(null);
        setUploadProgress(0);
    };

    // A step change moves the focus to the new title (as the ModalRouter does), never into a field.
    useLayoutEffect(() => {
        if (isOpened && previousStepRef.current !== step) {
            titleRef.current?.focus({ preventScroll: true });
        }
        previousStepRef.current = step;
    }, [isOpened, step]);

    const onOpenChange = (isOpen: boolean) => {
        if (!isOpen && isUploading) {
            return;
        }

        if (!isOpen) {
            onResetUploadDraft();
            setStep('actions');
        }

        setIsOpened(isOpen);
    };

    const onBackToActions = () => {
        if (isUploading) {
            return;
        }

        onResetUploadDraft();
        setStep('actions');
    };

    const onSelectFile = (file?: File) => {
        if (!file || isUploading) {
            return;
        }

        const nextValidationError = validateImageFile(file);

        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = undefined;
        }

        setValidationError(nextValidationError);
        setSelectedFile(nextValidationError ? undefined : file);
        setUploadProgress(0);
        setStep('upload');

        if (nextValidationError) {
            setPreviewUrl(undefined);
            return;
        }

        const nextPreviewUrl = URL.createObjectURL(file);
        previewUrlRef.current = nextPreviewUrl;
        setPreviewUrl(nextPreviewUrl);
    };

    const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        onSelectFile(event.target.files?.[0]);
        event.target.value = '';
    };

    const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
        event.preventDefault();
    };

    const onDrop = (event: DragEvent<HTMLLabelElement>) => {
        event.preventDefault();
        onSelectFile(event.dataTransfer.files[0]);
    };

    const onUpload = () => {
        if (!selectedFile || isUploading) {
            return;
        }

        setUploadProgress(0);

        uploadAvatar({ file: selectedFile, onProgress: setUploadProgress })
            .then(() => {
                toast.success(t('toasts:settings.avatarUpdated'));
                onResetUploadDraft();
                setStep('actions');
                setIsOpened(false);
            })
            .catch(() => {
                setUploadProgress(0);
            });
    };

    const resolvedPreviewUrl = previewUrl ?? user?.picture ?? '';

    if (step === 'actions') {
        return (
            // i470 A2: an action sheet on phone, a 480 Dialog from `sm`. Each row is a label around
            // a native file input, so the tap itself opens the camera or the picker (iOS PWA too).
            // Remove photo is not offered: KB USR-070 (no removal without a replacement, no API).
            <Sheet
                open={isOpened}
                onOpenChange={onOpenChange}
                trigger={isValidElement(children) ? children : undefined}
                title={t('avatarModal.sheetTitle')}
                titleRef={titleRef}
            >
                <List dividerInset="leading">
                    <ListRow
                        as="label"
                        leading={
                            <>
                                <CameraIcon size={20} aria-hidden="true" />
                                <input
                                    className={styles.hiddenInput}
                                    type="file"
                                    accept={IMAGE_FILE_ACCEPT}
                                    capture="user"
                                    onChange={onFileChange}
                                />
                            </>
                        }
                        title={t('avatarModal.takePhoto')}
                        titleWeight="regular"
                    />
                    <ListRow
                        as="label"
                        leading={
                            <>
                                <ImageIcon size={20} aria-hidden="true" />
                                <input
                                    className={styles.hiddenInput}
                                    type="file"
                                    accept={IMAGE_FILE_ACCEPT}
                                    onChange={onFileChange}
                                />
                            </>
                        }
                        title={t('avatarModal.chooseFromLibrary')}
                        titleWeight="regular"
                    />
                </List>
            </Sheet>
        );
    }

    return (
        // The upload step (L7): a Sheet on phone, a 480 Dialog from `sm`. Back returns to the
        // actions; while uploading nothing dismisses it.
        <Sheet
            open={isOpened}
            onOpenChange={onOpenChange}
            busy={isUploading}
            trigger={isValidElement(children) ? children : undefined}
            title={t('avatarModal.title')}
            titleRef={titleRef}
            description={t('avatarModal.description')}
            onBack={onBackToActions}
            isBackDisabled={isUploading}
            footer={
                <StickyActionBar
                    primary={
                        <Button
                            variant="primary"
                            disabled={!selectedFile || isUploading}
                            loading={isUploading}
                            onClick={onUpload}
                        >
                            {t('avatarModal.actions.upload')}
                        </Button>
                    }
                />
            }
        >
            <Flex direction="column" align="center" gap="5">
                <div
                    className={styles.previewBackdrop}
                    role="img"
                    aria-label={t('avatarModal.previewLabel')}
                >
                    <ProfileAvatar
                        name={user?.displayName}
                        src={resolvedPreviewUrl}
                        seed={user?.id}
                        size={128}
                        decorative
                    />
                </div>

                <label
                    className={styles.dropZone}
                    data-error={validationError !== null}
                    data-disabled={isUploading}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
                >
                    <input
                        className={styles.hiddenInput}
                        type="file"
                        accept={IMAGE_FILE_ACCEPT}
                        aria-label={t('avatarModal.pickerLabel')}
                        aria-describedby={pickerHintId}
                        disabled={isUploading}
                        onChange={onFileChange}
                    />

                    <Flex align="center" gap="3" minWidth="0">
                        <Avatar
                            size="3"
                            radius="full"
                            variant="soft"
                            color={PROP_COLOR.accent}
                            fallback={<ImageUpIcon size={20} />}
                        />
                        <Flex direction="column" gap="1" minWidth="0">
                            <Text weight="medium" truncate>
                                {selectedFile?.name ?? t('avatarModal.pickerTitle')}
                            </Text>
                            <Text id={pickerHintId} size="2" color={PROP_COLOR.neutral}>
                                {t('avatarModal.pickerHint')}
                            </Text>
                        </Flex>
                    </Flex>
                </label>

                {validationError && (
                    <Box width="100%">
                        <Banner variant="danger">
                            {t(`avatarModal.errors.${validationError}`)}
                        </Banner>
                    </Box>
                )}

                {isUploading && (
                    <Flex direction="column" gap="2" width="100%">
                        <Flex justify="between" align="center">
                            <Text size="2" weight="medium">
                                {t('avatarModal.uploading')}
                            </Text>
                            <Text size="2" color={PROP_COLOR.neutral}>
                                {t('avatarModal.progress', {
                                    progress: uploadProgress,
                                })}
                            </Text>
                        </Flex>
                        <ProgressBar
                            value={uploadProgress}
                            size="3"
                            aria-label={t('avatarModal.progressLabel')}
                        />
                    </Flex>
                )}
            </Flex>
        </Sheet>
    );
};

export { UserAvatarModal };
