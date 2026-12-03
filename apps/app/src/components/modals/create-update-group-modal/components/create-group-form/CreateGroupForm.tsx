import { useEffect, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group, GroupType } from 'entities/groups';
import { DEFAULT_GROUP_TYPE } from 'entities/groups';
import { toast } from 'helpers/toast';
import { useAppNavigate } from 'hooks/useAppNavigate';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useCreateGroup,
    useUploadGroupCover,
} from 'hooks/useGroupMutations';

import { Button } from 'basics/buttons';
import { OverlayScroll, StickyActionBar } from 'basics/overlays';
import { GROUP_TYPE_KEYS, GroupTypePicker } from 'components/group-type-picker';

import { useGroupCoverDraft } from '../../internal';
import { GroupCoverField } from '../group-cover-field';
import { GroupDetailsFields } from '../group-details-fields';

interface Props {
    onClose: () => void;
    /**
     * Unsaved input (#1010): any field filled in, a type or a cover picked; the task asks to
     * discard.
     */
    onDirtyChange: (isDirty: boolean) => void;
}

const CreateGroupForm = ({ onClose, onDirtyChange }: Props) => {
    const { t } = useTranslation('group');
    const navigate = useAppNavigate();
    const { createGroup, isPending: isCreatingGroup } = useCreateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    const isSaving = isCreatingGroup || isUploadingCover;
    const [inputName, setInputName] = useState('');
    const [inputDescription, setInputDescription] = useState('');
    // GRP-006: none picked until the person picks one; saved as OTHER when skipped.
    const [groupType, setGroupType] = useState<GroupType>();
    const [createdGroupForRetry, setCreatedGroupForRetry] = useState<Group>();
    const isGroupCreated = Boolean(createdGroupForRetry);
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
        inputName.trim() !== '' ||
        inputDescription.trim() !== '' ||
        groupType !== undefined ||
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
        toast.success(t('toasts:group.created', { name: savedGroup.name }));
        navigate(`${ROUTES.GROUP}/${savedGroup.id}`);
    };

    const onClickSave = () => {
        const normalizedGroupName = inputName.trim();
        const normalizedDescription = inputDescription.trim();

        if (!normalizedGroupName) {
            return;
        }

        const createRequest = createdGroupForRetry
            ? Promise.resolve(createdGroupForRetry)
            : createGroup({
                  groupName: normalizedGroupName,
                  groupDescription: normalizedDescription || undefined,
                  groupType: groupType ?? DEFAULT_GROUP_TYPE,
              })
                  .then(group => {
                      setCreatedGroupForRetry(group);
                      return group;
                  })
                  .catch((error: unknown) => {
                      toastGroupWriteError(error, t('toasts:group.createError'));
                      console.error('Error creating group:', error);
                      return Promise.reject(error);
                  });

        createRequest.then(uploadSelectedCover).then(onSaveSuccess, () => {
            // The request stages already show the error and keep the form open.
        });
    };

    // Once the group exists the primary retries the picked cover; with no file left (a rejected
    // pick drops it) it only finishes: closes and opens the group.
    const createdPrimaryLabel = selectedCoverFile
        ? t('modal.cover.retry')
        : t('common:buttons.close');
    const primaryLabel = isGroupCreated ? createdPrimaryLabel : t('common:buttons.createGroup');

    return (
        <>
            <OverlayScroll>
                {/* Board 2 b: the type chips, then the name, then the cover (#1067). */}
                <Flex direction="column" gap="4">
                    <GroupTypePicker
                        label={t('modal.type.label')}
                        value={groupType}
                        disabled={isSaving || isGroupCreated}
                        onValueChange={setGroupType}
                    />

                    <GroupDetailsFields
                        description={inputDescription}
                        isDescriptionCollapsible
                        isSaving={isSaving || isGroupCreated}
                        name={inputName}
                        // The picked type's hint; the typed name is never changed by a pick.
                        namePlaceholder={
                            groupType === undefined
                                ? undefined
                                : t(`modal.type.hints.${GROUP_TYPE_KEYS[groupType]}`)
                        }
                        onDescriptionChange={setInputDescription}
                        onNameChange={setInputName}
                    />

                    <GroupCoverField
                        coverUrl={coverPreviewUrl}
                        // GRP-019: the picked type's default cover while no file is picked (a
                        // picked file wins); none picked: the empty field. Never sent.
                        defaultCoverType={groupType}
                        isSaving={isSaving}
                        isUploadingCover={isUploadingCover}
                        uploadProgress={uploadProgress}
                        uploadError={uploadError}
                        onRetryUpload={onClickSave}
                        onFileSelect={selectCoverFile}
                        // Only a picked file can be dropped (a default cover is not one); once the
                        // group exists its cover is retried or replaced: nothing to remove.
                        onRemove={
                            isGroupCreated || selectedCoverFile === undefined
                                ? undefined
                                : clearCoverFile
                        }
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
                        {primaryLabel}
                    </Button>
                }
            />
        </>
    );
};

export { CreateGroupForm };
