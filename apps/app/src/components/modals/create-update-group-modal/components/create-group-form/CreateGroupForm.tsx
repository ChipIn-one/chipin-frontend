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
import { useGroupsListReader } from 'hooks/useGroupsList';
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
    /**
     * Busy without a group write running: a Retry reads the groups again first (#1292). The modal
     * treats it as saving (nothing dismisses it).
     */
    onBusyChange?: (isBusy: boolean) => void;
}

const NO_IDS: readonly string[] = [];

const memberShortName = (user: GroupUser): string => user.firstName?.trim() || user.displayName;

/** The backstop window of a lost create when no groups list was loaded before it (seconds). */
const LOST_CREATE_WINDOW_S = 5 * 60;

/** Names compare trimmed, with inner runs of whitespace as one space. */
const comparableName = (name: string): string => name.trim().replace(/\s+/g, ' ');

/**
 * The group a create with no answer may have made after all: the user's own group with one of the
 * sent names that was not among the groups loaded before the first create (`knownIds`). With no list
 * loaded then, the newest such group created in the last 5 minutes, by the device clock: a clock
 * off by minutes from the server's can miss it (a second create) or take an older one.
 */
const findLostCreate = (
    groups: readonly Group[],
    names: ReadonlySet<string>,
    knownIds: ReadonlySet<string> | undefined,
): Group | undefined => {
    const candidates = groups
        .filter(group => group.role === 'OWNER' && names.has(comparableName(group.name)))
        .sort((a, b) => b.createdAt - a.createdAt);

    if (knownIds) {
        return candidates.find(group => !knownIds.has(group.id));
    }
    const since = Date.now() / 1000 - LOST_CREATE_WINDOW_S;

    return candidates.find(group => group.createdAt >= since);
};

const CreateGroupForm = ({ onClose, onDirtyChange, onBusyChange }: Props) => {
    const { t } = useTranslation('group');
    const friendsLabelId = useId();
    const joinNames = (names: readonly string[]): string =>
        joinFriendNames(names, parts => t('friendPicker.namesAnd', parts));
    const { friends } = useKnownUsers();
    const navigate = useAppNavigate();
    const { createGroup, isPending: isCreatingGroup } = useCreateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    const groupsReader = useGroupsListReader();
    // A send runs: from a lost-create check through its create and cover upload (`isSending`).
    const [isSendRunning, setIsSendRunning] = useState(false);
    const isSaving = isCreatingGroup || isUploadingCover || isSendRunning;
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
    const setSending = (isOn: boolean) => {
        isSending.current = isOn;
        setIsSendRunning(isOn);
    };
    const retryToastId = useRef<ToastId | undefined>(undefined);
    // The names (comparable) the creates with no answer sent, until a create gets any answer or
    // the group one of them made is found: that group has one of these names.
    const unansweredNames = useRef(new Set<string>());
    // The ids of the groups loaded before the first create was sent (undefined: no list loaded);
    // `null` until then.
    const knownGroupIds = useRef<ReadonlySet<string> | undefined | null>(null);
    // A check that ends after the form closed does nothing.
    const isMounted = useRef(true);
    // After the check the form acts as it is then, never as it was when it started: it opens the
    // group a lost answer made, or sends (a cleared name shows its error).
    const afterCheckRef = useRef<(lostGroup: Group | undefined) => void>(() => undefined);

    const dismissRetryToast = () => {
        if (retryToastId.current !== undefined) {
            toast.dismiss(retryToastId.current);
            retryToastId.current = undefined;
        }
    };

    // The form closes (created, cancelled): its Retry goes with it.
    useEffect(() => {
        isMounted.current = true;

        return () => {
            isMounted.current = false;
            if (retryToastId.current !== undefined) {
                toast.dismiss(retryToastId.current);
            }
        };
    }, []);

    useEffect(() => {
        onBusyChange?.(isSendRunning);
    }, [isSendRunning, onBusyChange]);
    useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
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

    // `isLostCreate`: the group a create with no answer made; the form's later edits were not
    // sent, and the toast says the group exists.
    const onSaveSuccess = (savedGroup: Group, isLostCreate = false) => {
        // The members the server added with the group (its response), never a local list.
        const addedNames = savedGroup.members
            .filter(member => member.user.id !== savedGroup.creator.id)
            .map(member => memberShortName(member.user));

        onClose();
        if (isLostCreate) {
            toast.info(t('toasts:group.createdAlready'));
        }
        if (addedNames.length > 0) {
            if (isLostCreate) {
                navigate(`${ROUTES.GROUP}/${savedGroup.id}`);
                return;
            }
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

    const showNoAnswerToast = () => {
        retryToastId.current = toast.error(t('toasts:group.createNetworkError'), {
            action: {
                label: t('friendPicker.retry'),
                onClick: () => void checkLostCreate(),
            },
        });
    };

    // A create has no client id (not idempotent), so a lost answer may have made the group. Until
    // a create gets an answer, a send (Retry or the primary) reads the groups again first and opens
    // that group instead of sending a second create. A read that cannot run or fails (offline, an
    // error) sends nothing: the connection toast with Retry shows again.
    const checkLostCreate = (): Promise<void> => {
        if (isSending.current || unansweredNames.current.size === 0) {
            return Promise.resolve();
        }
        setSending(true);
        dismissRetryToast();

        return groupsReader.readFreshGroups().then(groups => {
            if (!isMounted.current) {
                return;
            }
            // Ended and, when it sends, started again in this one callback: React commits both
            // together, so the modal stays busy from the check through the create.
            setSending(false);
            if (!groups) {
                showNoAnswerToast();
                return;
            }
            const lostGroup = findLostCreate(
                groups,
                unansweredNames.current,
                knownGroupIds.current ?? undefined,
            );

            if (lostGroup) {
                unansweredNames.current.clear();
            }
            afterCheckRef.current(lostGroup);
        });
    };

    // `existing`: the group a lost create answer made (Retry found it); it is opened, not sent.
    const onClickSave = (existing?: Group) => {
        const normalizedGroupName = inputName.trim();
        const normalizedDescription = inputDescription.trim();

        if ((!normalizedGroupName && !existing) || isSending.current) {
            return;
        }
        setSending(true);
        dismissRetryToast();
        // The refusal banner stays until the next submit.
        setRefusedNames(undefined);

        const knownGroup = existing ?? createdGroupForRetry;

        if (existing) {
            setCreatedGroupForRetry(existing);
        }

        if (!knownGroup && knownGroupIds.current === null) {
            knownGroupIds.current = groupsReader.cachedGroupIds();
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
                      unansweredNames.current.clear();
                      setCreatedGroupForRetry(group);
                      return group;
                  })
                  .catch((error: unknown) => {
                      const refused = rejectedMemberIds(error);

                      // Any answer ends the check; a refusal before sending changes nothing.
                      if (!(error instanceof GroupWriteRefusedError) && !isNoResponseError(error)) {
                          unansweredNames.current.clear();
                      }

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
                          unansweredNames.current.add(comparableName(normalizedGroupName));
                          showNoAnswerToast();
                      }
                      console.error('Error creating group:', error);
                      return Promise.reject(error);
                  });

        void createRequest
            .then(uploadSelectedCover)
            .then(
                group => onSaveSuccess(group, existing !== undefined),
                () => {
                    // The request stages already show the error and keep the form open.
                },
            )
            .finally(() => {
                setSending(false);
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

    const showNameError = () => {
        setIsSubmitAttempted(true);
        document.getElementById(nameId)?.scrollIntoView({ block: 'center' });
    };

    const onPrimaryClick = () => {
        if (isNameMissing) {
            showNameError();
            return;
        }
        // A create got no answer: check for the group it may have made before sending again.
        if (!isGroupCreated && unansweredNames.current.size > 0) {
            void checkLostCreate();
            return;
        }
        onClickSave();
    };

    useEffect(() => {
        afterCheckRef.current = lostGroup => {
            if (lostGroup) {
                onClickSave(lostGroup);
            } else if (isNameMissing) {
                showNameError();
            } else {
                onClickSave();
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
