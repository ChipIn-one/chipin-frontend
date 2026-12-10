import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex } from '@radix-ui/themes';
import { ChevronDownIcon, ImageIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group, GroupType, GroupUser } from 'entities/groups';
import { DEFAULT_GROUP_TYPE, rejectedMemberIds } from 'entities/groups';
import { isNoResponseError } from 'helpers/errors';
import { NEW_GROUP_NAV_STATE } from 'helpers/newGroupInvite';
import { toast, type ToastId } from 'helpers/toast';
import { useAppNavigate } from 'hooks/useAppNavigate';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useCreateGroup,
    useUploadGroupCover,
} from 'hooks/useGroupMutations';
import { useGroupsList } from 'hooks/useGroupsList';
import { useKnownUsers } from 'hooks/useKnownUsers';

import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { List, ListRow } from 'basics/list';
import { OverlayScroll, StickyActionBar } from 'basics/overlays';
import { FriendPicker, friendShortName, joinFriendNames } from 'components/friend-picker';
import { GROUP_TYPE_KEYS, GroupTypePicker } from 'components/group-type-picker';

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

/** How recent a group must be to count as the answer a create lost (seconds). */
const LOST_CREATE_WINDOW_S = 5 * 60;

/**
 * The group a create with no answer may have made after all: the user's own group of that name,
 * created in the last 5 minutes (the newest one).
 */
const findLostCreate = (groups: readonly Group[], name: string): Group | undefined => {
    const since = Date.now() / 1000 - LOST_CREATE_WINDOW_S;

    return groups
        .filter(group => group.role === 'OWNER' && group.name === name && group.createdAt >= since)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
};

const CreateGroupForm = ({ onClose, onDirtyChange }: Props) => {
    const { t } = useTranslation('group');
    const friendsLabelId = useId();
    const joinNames = (names: readonly string[]): string =>
        joinFriendNames(names, parts => t('friendPicker.namesAnd', parts));
    const { friends } = useKnownUsers();
    const navigate = useAppNavigate();
    const { createGroup, isPending: isCreatingGroup } = useCreateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    const { readFreshGroups } = useGroupsList();
    // A Retry first reads the groups again (a lost answer may have created the group).
    const [isCheckingRetry, setIsCheckingRetry] = useState(false);
    const isSaving = isCreatingGroup || isUploadingCover || isCheckingRetry;
    const [inputName, setInputName] = useState('');
    // #1025: the name was left once, or the dimmed primary was pressed with no name.
    const [isNameTouched, setIsNameTouched] = useState(false);
    const [isSubmitAttempted, setIsSubmitAttempted] = useState(false);
    const nameId = useId();
    const createHintId = useId();
    const [inputDescription, setInputDescription] = useState('');
    // GRP-006: none picked until the person picks one; saved as OTHER when skipped.
    const [groupType, setGroupType] = useState<GroupType>();
    const [createdGroupForRetry, setCreatedGroupForRetry] = useState<Group>();
    // GRP-007: the friends added at creation, and the ids the server refused (GRP-003): they leave
    // the picker and are named in the banner until the next submit.
    const [pickedIds, setPickedIds] = useState<readonly string[]>(NO_IDS);
    // A pick the friends list no longer has (a reload dropped them: removed, blocked) is neither
    // shown nor sent; the next change of the selection drops it from the state too.
    const memberIds = useMemo(() => {
        if (!friends) {
            return pickedIds;
        }
        const known = new Set(friends.map(friend => friend.user.id));

        return pickedIds.every(id => known.has(id))
            ? pickedIds
            : pickedIds.filter(id => known.has(id));
    }, [friends, pickedIds]);
    const [refusedIds, setRefusedIds] = useState<readonly string[]>(NO_IDS);
    const [refusedNames, setRefusedNames] = useState<string[]>();
    // #1180: the cover is an optional row that opens today's cover picker in place.
    const [isCoverOpen, setIsCoverOpen] = useState(false);
    const coverFieldId = useId();
    const isGroupCreated = Boolean(createdGroupForRetry);
    // #1101 board 3 c: a create that got no answer offers Retry in the connection toast. One send
    // at a time: the primary button and the toast Retry share it.
    const isSending = useRef(false);
    const retryToastId = useRef<ToastId | undefined>(undefined);
    // The name the unanswered create sent: the group it may have made has that name.
    const unansweredName = useRef<string | undefined>(undefined);
    // The toast Retry acts on the form as it is then, never as it was when the toast showed: it
    // opens the group a lost answer made, or presses the primary (a cleared name shows its error).
    const retryRef = useRef<(lostGroup: Group | undefined) => void>(() => undefined);

    const dismissRetryToast = () => {
        if (retryToastId.current !== undefined) {
            toast.dismiss(retryToastId.current);
            retryToastId.current = undefined;
        }
    };

    // The form closes (created, cancelled): its Retry goes with it.
    useEffect(
        () => () => {
            if (retryToastId.current !== undefined) {
                toast.dismiss(retryToastId.current);
            }
        },
        [],
    );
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
        if (addedNames.length > 0) {
            // GRP-007, #1101 board 4 a: friends were added, so no InviteSheet; a toast names them.
            toast.success(
                t('toasts:group.createdWithFriends', {
                    names: joinNames(addedNames),
                    count: addedNames.length,
                }),
            );
            navigate(`${ROUTES.GROUP}/${savedGroup.id}`);
            return;
        }
        // #1180 Q1 A: the new group opens with its InviteSheet on top, without a "Group created"
        // toast (board d).
        navigate(`${ROUTES.GROUP}/${savedGroup.id}`, { state: NEW_GROUP_NAV_STATE });
    };

    // GRP-003: the whole create was refused for these ids; the form and the other picks stay.
    const onMembersRefused = (ids: readonly string[]) => {
        const refused = new Set(ids);
        const names = (friends ?? [])
            .filter(friend => refused.has(friend.user.id))
            .map(friendShortName);

        setPickedIds(previous => previous.filter(id => !refused.has(id)));
        setRefusedIds(previous => [...previous, ...ids.filter(id => !previous.includes(id))]);
        setRefusedNames(names);
    };

    // The toast Retry: a create has no client id (not idempotent), so a lost answer may have made
    // the group. The groups are read again first; the user's own group of the sent name from the last
    // 5 minutes is opened instead of sending a second create.
    const retryUnanswered = (): Promise<void> => {
        const sentName = unansweredName.current;

        if (isSending.current) {
            return Promise.resolve();
        }
        isSending.current = true;
        dismissRetryToast();
        setIsCheckingRetry(true);

        return readFreshGroups()
            .then(
                groups =>
                    groups && sentName !== undefined ? findLostCreate(groups, sentName) : undefined,
                () => undefined,
            )
            .then(lostGroup => {
                isSending.current = false;
                setIsCheckingRetry(false);
                retryRef.current(lostGroup);
            });
    };

    // `existing`: the group a lost create answer made (Retry found it); it is opened, not sent.
    const onClickSave = (existing?: Group) => {
        const normalizedGroupName = inputName.trim();
        const normalizedDescription = inputDescription.trim();

        if ((!normalizedGroupName && !existing) || isSending.current) {
            return;
        }
        isSending.current = true;
        dismissRetryToast();
        // The refusal banner stays until the next submit.
        setRefusedNames(undefined);

        const knownGroup = existing ?? createdGroupForRetry;

        if (existing) {
            setCreatedGroupForRetry(existing);
        }

        const createRequest = knownGroup
            ? Promise.resolve(knownGroup)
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
                      } else if (
                          error instanceof GroupWriteRefusedError ||
                          !isNoResponseError(error)
                      ) {
                          // A refusal (offline, signed out) or any backend answer (a codeless 5xx,
                          // an unreadable 502 included) keeps the generic message, no Retry.
                          toastGroupWriteError(error, t('toasts:group.createError'));
                      } else {
                          // No answer (network): the form and the picks stay; Retry checks whether
                          // the group was made after all, then sends again.
                          unansweredName.current = normalizedGroupName;
                          retryToastId.current = toast.error(t('toasts:group.createNetworkError'), {
                              action: {
                                  label: t('friendPicker.retry'),
                                  onClick: () => void retryUnanswered(),
                              },
                          });
                      }
                      console.error('Error creating group:', error);
                      return Promise.reject(error);
                  });

        void createRequest
            .then(uploadSelectedCover)
            .then(onSaveSuccess, () => {
                // The request stages already show the error and keep the form open.
            })
            .finally(() => {
                isSending.current = false;
            });
    };

    // Once the group exists the primary retries the picked cover; with no file left (a rejected
    // pick drops it) it only finishes: closes and opens the group.
    const createdPrimaryLabel = selectedCoverFile
        ? t('modal.cover.retry')
        : t('common:buttons.close');
    const primaryLabel = isGroupCreated ? createdPrimaryLabel : t('common:buttons.createGroup');
    // #1025: with no name the primary is dimmed (`aria-disabled`, still focusable) with a calm
    // hint; a press is a submit attempt: the name error shows and scrolls into view, the focus
    // stays on the primary (no keyboard by itself, #1123). Once the group exists the name is set.
    const isNameMissing = !isGroupCreated && !inputName.trim();
    const isNameErrorVisible = isNameTouched || isSubmitAttempted;
    const isCreateHintShown = isNameMissing && !isNameErrorVisible && !isSaving;
    // The name's error replaced the hint: the dimmed primary still names why it is dimmed.
    let primaryDescribedBy: string | undefined;

    if (isCreateHintShown) {
        primaryDescribedBy = createHintId;
    } else if (isNameMissing && isNameErrorVisible) {
        primaryDescribedBy = `${nameId}-error`;
    }

    const onPrimaryClick = () => {
        if (isNameMissing) {
            setIsSubmitAttempted(true);
            document.getElementById(nameId)?.scrollIntoView({ block: 'center' });
            return;
        }
        onClickSave();
    };

    useEffect(() => {
        retryRef.current = lostGroup => {
            if (lostGroup) {
                onClickSave(lostGroup);
            } else {
                onPrimaryClick();
            }
        };
    });

    // A picked file or a failed upload keeps the picker shown.
    const isCoverShown =
        isCoverOpen || selectedCoverFile !== undefined || uploadError !== undefined;

    return (
        <>
            <OverlayScroll>
                {/* #1180 board c: the type chips, the name with its helper, the optional cover row;
                    #1101 board 1 a: Add friends after them, board 3 a: a refusal banner above. */}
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
                        nameHint={t('modal.fields.nameHint')}
                        nameId={nameId}
                        isNameErrorVisible={isNameErrorVisible}
                        onNameBlur={() => setIsNameTouched(true)}
                        // The picked type's hint; the typed name is never changed by a pick.
                        namePlaceholder={
                            groupType === undefined
                                ? undefined
                                : t(`modal.type.hints.${GROUP_TYPE_KEYS[groupType]}`)
                        }
                        onDescriptionChange={setInputDescription}
                        onNameChange={setInputName}
                    />

                    <List className={styles.list}>
                        <ListRow
                            as="button"
                            height="double"
                            leading={
                                <Avatar
                                    size="3"
                                    radius="medium"
                                    variant="soft"
                                    color={PROP_COLOR.neutral}
                                    fallback={<ImageIcon size={20} aria-hidden />}
                                />
                            }
                            title={t('modal.cover.add')}
                            titleWeight="regular"
                            description={t('modal.cover.addDescription')}
                            trailing={
                                <ChevronDownIcon
                                    size={16}
                                    aria-hidden
                                    className={styles.chevron}
                                    data-open={isCoverShown}
                                />
                            }
                            aria-expanded={isCoverShown}
                            aria-controls={coverFieldId}
                            disabled={isSaving}
                            onClick={() => setIsCoverOpen(open => !open)}
                        />
                    </List>

                    <div id={coverFieldId} hidden={!isCoverShown}>
                        {isCoverShown ? (
                            <GroupCoverField
                                coverUrl={coverPreviewUrl}
                                // GRP-019: the picked type's default cover while no file is picked (a
                                // picked file wins); none picked: the empty field. Never sent.
                                defaultCoverType={groupType}
                                isSaving={isSaving}
                                isUploadingCover={isUploadingCover}
                                uploadProgress={uploadProgress}
                                uploadError={uploadError}
                                onRetryUpload={() => onClickSave()}
                                onFileSelect={selectCoverFile}
                                // Only a picked file can be dropped (a default cover is not one); once the
                                // group exists its cover is retried or replaced: nothing to remove.
                                onRemove={
                                    isGroupCreated || selectedCoverFile === undefined
                                        ? undefined
                                        : clearCoverFile
                                }
                            />
                        ) : null}
                    </div>

                    <section className={styles.friends} aria-labelledby={friendsLabelId}>
                        <p id={friendsLabelId} className={styles.friendsLabel}>
                            {t('modal.friends.label')}{' '}
                            <span className={styles.optional}>{t('modal.friends.optional')}</span>
                        </p>
                        <FriendPicker
                            selectedIds={memberIds}
                            onSelectedIdsChange={setPickedIds}
                            excludedIds={refusedIds}
                            disabled={isSaving || isGroupCreated}
                            selectionHint={t('modal.friends.joinNow')}
                        />
                    </section>
                </Flex>
            </OverlayScroll>

            <StickyActionBar
                primaryHint={isCreateHintShown ? t('modal.fields.createHint') : undefined}
                primaryHintId={createHintId}
                isPrimaryHintReserved={isNameMissing && isNameErrorVisible}
                primary={
                    // Never native `disabled` for validation: Tab and screen readers skip it.
                    <Button
                        variant="primary"
                        disabled={isSaving}
                        loading={isSaving}
                        aria-disabled={isNameMissing || undefined}
                        aria-describedby={primaryDescribedBy}
                        onClick={onPrimaryClick}
                    >
                        {primaryLabel}
                    </Button>
                }
            />
        </>
    );
};

export { CreateGroupForm };
