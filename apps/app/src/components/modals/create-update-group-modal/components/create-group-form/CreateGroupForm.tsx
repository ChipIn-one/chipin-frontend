import { useEffect, useId, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group, GroupType, GroupUser } from 'entities/groups';
import { DEFAULT_GROUP_TYPE, rejectedMemberIds } from 'entities/groups';
import { toast } from 'helpers/toast';
import { useAppNavigate } from 'hooks/useAppNavigate';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useCreateGroup,
    useUploadGroupCover,
} from 'hooks/useGroupMutations';
import { useKnownUsers } from 'hooks/useKnownUsers';

import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { OverlayScroll, StickyActionBar } from 'basics/overlays';
import { FriendPicker, friendShortName, joinFriendNames } from 'components/friend-picker';
import { defaultGroupCover, GROUP_TYPE_KEYS, GroupTypePicker } from 'components/group-type-picker';

import { useGroupCoverDraft } from '../../internal';
import { GroupCoverField } from '../group-cover-field';
import { GroupDetailsFields } from '../group-details-fields';

import styles from './CreateGroupForm.module.css';

interface Props {
    onClose: () => void;
    /**
     * Unsaved input (#1010): any field filled in, a type or a cover picked; the task asks to
     * discard.
     */
    onDirtyChange: (isDirty: boolean) => void;
}

const NO_IDS: readonly string[] = [];

const memberShortName = (user: GroupUser): string => user.firstName?.trim() || user.displayName;

const CreateGroupForm = ({ onClose, onDirtyChange }: Props) => {
    const { t } = useTranslation('group');
    const friendsLabelId = useId();
    const joinNames = (names: readonly string[]): string =>
        joinFriendNames(names, parts => t('friendPicker.namesAnd', parts));
    const { friends } = useKnownUsers();
    const navigate = useAppNavigate();
    const { createGroup, isPending: isCreatingGroup } = useCreateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    const isSaving = isCreatingGroup || isUploadingCover;
    const [inputName, setInputName] = useState('');
    const [inputDescription, setInputDescription] = useState('');
    // GRP-006: none picked until the person picks one; saved as OTHER when skipped.
    const [groupType, setGroupType] = useState<GroupType>();
    const [createdGroupForRetry, setCreatedGroupForRetry] = useState<Group>();
    // GRP-007: the friends added at creation, and the ids the server refused (GRP-003): they leave
    // the picker and are named in the banner until the next submit.
    const [memberIds, setMemberIds] = useState<readonly string[]>(NO_IDS);
    const [refusedIds, setRefusedIds] = useState<readonly string[]>(NO_IDS);
    const [refusedNames, setRefusedNames] = useState<string[]>();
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
        selectedCoverFile !== undefined ||
        memberIds.length > 0;
    // The picked type's default cover shows only while no file is picked: a picked file wins.
    const defaultCoverUrl = groupType === undefined ? undefined : defaultGroupCover(groupType);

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
        // The members the server added with the group (its response), never a local list.
        const addedNames = savedGroup.members
            .filter(member => member.user.id !== savedGroup.creator.id)
            .map(member => memberShortName(member.user));

        onClose();
        toast.success(
            addedNames.length > 0
                ? t('toasts:group.createdWithFriends', {
                      names: joinNames(addedNames),
                      count: addedNames.length,
                  })
                : t('toasts:group.created', { name: savedGroup.name }),
        );
        navigate(`${ROUTES.GROUP}/${savedGroup.id}`);
    };

    // GRP-003: the whole create was refused for these ids; the form and the other picks stay.
    const onMembersRefused = (ids: readonly string[]) => {
        const refused = new Set(ids);
        const names = (friends ?? [])
            .filter(friend => refused.has(friend.user.id))
            .map(friendShortName);

        setMemberIds(previous => previous.filter(id => !refused.has(id)));
        setRefusedIds(previous => [...previous, ...ids.filter(id => !previous.includes(id))]);
        setRefusedNames(names);
    };

    const onClickSave = () => {
        const normalizedGroupName = inputName.trim();
        const normalizedDescription = inputDescription.trim();

        if (!normalizedGroupName) {
            return;
        }
        // The refusal banner stays until the next submit.
        setRefusedNames(undefined);

        const createRequest = createdGroupForRetry
            ? Promise.resolve(createdGroupForRetry)
            : createGroup({
                  groupName: normalizedGroupName,
                  groupDescription: normalizedDescription || undefined,
                  groupType: groupType ?? DEFAULT_GROUP_TYPE,
                  memberIds,
              })
                  .then(group => {
                      setCreatedGroupForRetry(group);
                      return group;
                  })
                  .catch((error: unknown) => {
                      const refused = rejectedMemberIds(error);

                      if (refused) {
                          onMembersRefused(refused);
                      } else {
                          toastGroupWriteError(error, t('toasts:group.createError'));
                      }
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
                {/* Board 2 b: the type chips, then the name, then the cover (#1067); #1101 board
                    1 a: Add friends after them, board 3 a: a refusal banner above the form. */}
                <Flex direction="column" gap="4">
                    {refusedNames === undefined ? null : (
                        <Banner
                            variant="danger"
                            long
                            title={
                                refusedNames.length > 0
                                    ? t('modal.friends.notConnectedTitle', {
                                          names: joinNames(refusedNames),
                                      })
                                    : t('modal.friends.notConnectedTitleUnknown')
                            }
                        >
                            {t('modal.friends.notConnectedBody')}
                        </Banner>
                    )}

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
                        coverUrl={coverPreviewUrl ?? defaultCoverUrl}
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

                    <section className={styles.friends} aria-labelledby={friendsLabelId}>
                        <p id={friendsLabelId} className={styles.friendsLabel}>
                            {t('modal.friends.label')}{' '}
                            <span className={styles.optional}>{t('modal.friends.optional')}</span>
                        </p>
                        <FriendPicker
                            selectedIds={memberIds}
                            onSelectedIdsChange={setMemberIds}
                            excludedIds={refusedIds}
                            disabled={isSaving || isGroupCreated}
                            selectionHint={t('modal.friends.joinNow')}
                        />
                    </section>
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
