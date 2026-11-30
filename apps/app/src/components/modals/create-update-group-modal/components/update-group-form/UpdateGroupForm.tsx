import { useEffect, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { toast } from 'helpers/toast';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useUpdateGroup,
    useUploadGroupCover,
} from 'hooks/useGroupMutations';

import { Button } from 'basics/buttons';
import { OverlayScroll, StickyActionBar } from 'basics/overlays';

import { useGroupCoverDraft } from '../../internal';
import { GroupCoverField } from '../group-cover-field';
import { GroupDetailsFields } from '../group-details-fields';

interface Props {
    /** The group being edited. */
    group: Group;
    onClose: () => void;
    /** Unsaved input (#1010): a field differs from the opened group or a cover is picked. */
    onDirtyChange: (isDirty: boolean) => void;
}

/** The group as the last successful update returned it, with the details that update sent. */
interface SavedUpdate {
    group: Group;
    name: string;
    description: string;
}

const UpdateGroupForm = ({ group: editedGroup, onClose, onDirtyChange }: Props) => {
    const { t } = useTranslation('group');
    const { updateGroup, isPending: isUpdatingGroup } = useUpdateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    const isSaving = isUpdatingGroup || isUploadingCover;
    const [inputName, setInputName] = useState(editedGroup.name);
    const [inputDescription, setInputDescription] = useState(editedGroup.description ?? '');
    // Kept after the details were saved but the cover upload failed: Try again uploads only.
    const [savedUpdate, setSavedUpdate] = useState<SavedUpdate>();
    const {
        coverPreviewUrl,
        selectedCoverFile,
        uploadProgress,
        uploadError,
        selectCoverFile,
        clearCoverFile,
        setUploadProgress,
        setUploadError,
    } = useGroupCoverDraft(isSaving);
    const isDirty =
        inputName !== editedGroup.name ||
        inputDescription !== (editedGroup.description ?? '') ||
        selectedCoverFile !== undefined;

    useEffect(() => {
        onDirtyChange(isDirty);
    }, [isDirty, onDirtyChange]);

    const uploadSelectedCover = (group: Group): Promise<Group> => {
        if (!selectedCoverFile) {
            return Promise.resolve(group);
        }

        setUploadProgress(0);
        setUploadError(undefined);

        return uploadGroupCover({
            groupId: group.id,
            file: selectedCoverFile,
            onProgress: setUploadProgress,
        }).catch((error: unknown) => {
            setUploadProgress(0);
            // A refusal (offline, signed out) keeps its own message; a failed upload stays in the
            // cover field with Try again.
            if (error instanceof GroupWriteRefusedError) {
                toastGroupWriteError(error, t('toasts:group.coverUploadError'));
            } else {
                setUploadError(t('toasts:group.coverUploadError'));
            }
            console.error('Error uploading group cover:', error);
            return Promise.reject(error);
        });
    };

    const onSaveSuccess = (savedGroup: Group) => {
        onClose();
        toast.success(t('toasts:group.updated', { name: savedGroup.name }));
    };

    const onClickSave = () => {
        const normalizedGroupName = inputName.trim();
        const normalizedDescription = inputDescription.trim();

        if (!normalizedGroupName) {
            return;
        }

        updateGroup({
            groupId: editedGroup.id,
            groupName: normalizedGroupName,
            groupDescription: normalizedDescription,
        })
            .then(savedGroup => {
                setSavedUpdate({
                    group: savedGroup,
                    name: normalizedGroupName,
                    description: normalizedDescription,
                });
                return savedGroup;
            })
            .catch((error: unknown) => {
                toastGroupWriteError(error, t('toasts:group.updateError'));
                console.error('Error updating group:', error);
                return Promise.reject(error);
            })
            .then(uploadSelectedCover)
            .then(onSaveSuccess, () => {
                // The request stages already show the error and keep the form open.
            });
    };

    // Try again on the cover: with the details as the successful update saved them, only the
    // upload runs again; details changed since then go through the full save.
    const onRetryUpload = () => {
        const isSavedUpdateCurrent =
            savedUpdate !== undefined &&
            savedUpdate.name === inputName.trim() &&
            savedUpdate.description === inputDescription.trim();

        if (!isSavedUpdateCurrent) {
            onClickSave();
            return;
        }

        uploadSelectedCover(savedUpdate.group).then(onSaveSuccess, () => {
            // The upload stage already shows the error and keeps the form open.
        });
    };

    const coverUrl = coverPreviewUrl ?? editedGroup.coverUrl;

    return (
        <>
            <OverlayScroll>
                <Flex direction="column" gap="4">
                    <GroupCoverField
                        coverUrl={coverUrl}
                        isSaving={isSaving}
                        isUploadingCover={isUploadingCover}
                        uploadProgress={uploadProgress}
                        uploadError={uploadError}
                        onRetryUpload={onRetryUpload}
                        onFileSelect={selectCoverFile}
                        // A picked file can be dropped; the API has no delete for a saved cover.
                        onRemove={selectedCoverFile ? clearCoverFile : undefined}
                    />

                    <GroupDetailsFields
                        description={inputDescription}
                        isSaving={isSaving}
                        name={inputName}
                        onDescriptionChange={setInputDescription}
                        onNameChange={setInputName}
                    />
                </Flex>
            </OverlayScroll>

            <StickyActionBar
                primary={
                    <Button
                        variant="primary"
                        disabled={!inputName.trim() || isSaving}
                        loading={isSaving}
                        onClick={onClickSave}
                    >
                        {t('common:buttons.saveGroup')}
                    </Button>
                }
            />
        </>
    );
};

export { UpdateGroupForm };
