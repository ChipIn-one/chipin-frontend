import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckIcon, LogOutIcon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GROUP_DESCRIPTION_MAX_LENGTH, GROUP_NAME_MAX_LENGTH } from 'constants/groupFields';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group, GroupType } from 'entities/groups';
import { GROUP_TYPES } from 'entities/groups';
import { cx } from 'helpers/cx';
import { resolveApiErrorMessageFromError } from 'helpers/errors';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useUpdateGroup,
    useUploadGroupCover,
} from 'hooks/useGroupMutations';
import { useRequiresOnline } from 'hooks/useRequiresOnline';

import { Button } from 'basics/buttons';
import { Field, PhotoField, TextArea, TextField } from 'basics/field';
import { List } from 'basics/list';
import { Select } from 'basics/Select';
import { DefaultGroupCover, GROUP_TYPE_KEYS } from 'components/group-type-picker';
import { LeaveGroupAlertDialog } from 'components/modals/leave-group-alert-dialog';
import { RemoveGroupAlertDialog } from 'components/modals/remove-group-alert-dialog';
import { OnlineOnly } from 'components/online-only';

import { GroupSimplifyDebtsRow } from './GroupSimplifyDebtsRow';

import styles from './GroupSettingsForm.module.css';

/** How long the card head says "Saved" after a save. */
const SAVED_VISIBLE_MS = 2000;

interface Props {
    group: Group;
}

/** A photo picked for the cover: uploaded at once; a failed upload stays with Try again. */
interface CoverPick {
    file: File;
    previewUrl: string;
    error?: string;
}

/** Enter (not while an IME composes, not with Shift in a multi-line field) saves the field. */
const isSaveKey = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): boolean =>
    event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;

/**
 * GRP-066: the desktop (`lg`) Settings tab of a group, a form of section cards with each field's
 * label and hint on the left and its control on the right. `Group`: the name, the optional
 * description, the `Type` select (GRP-025), the cover photo (the current cover or the type's
 * default one, GRP-019) and Simplify debts (`GRP-023`); `Danger zone` last: `Leave group`
 * (outlined) and, for the owner, `Delete group` (filled), each opening its confirmation. Every
 * field saves on its own (text on blur or Enter, the type and a photo at once); the card head says
 * so and briefly confirms a save; a failed save shows under its field. No field takes the focus
 * when the tab opens. Members and Add people are in the supporting pane only.
 */
const GroupSettingsForm = ({ group }: Props) => (
    // One form per group: drafts, errors, a pending type or a failed cover pick of one group never
    // reach another (the group route is not keyed).
    <GroupSettingsFormContent key={group.id} group={group} />
);

const GroupSettingsFormContent = ({ group }: Props) => {
    const { t } = useTranslation(['group', 'common', 'toasts']);
    const { updateGroup, isPending: isUpdating } = useUpdateGroup();
    const { uploadGroupCover, isPending: isUploadingCover } = useUploadGroupCover();
    // KB NET-006: group writes need the network. Offline the text fields turn read-only (they keep
    // the focus and the typed text, so a blur still fires) and the type select is disabled; each
    // is described by the card head, which says why. A draft is kept and saved on the next blur
    // or Enter once online.
    const isUpdateBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupUpdate);
    const isCoverBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupCover);
    const groupHeadingId = useId();
    const dangerHeadingId = useId();
    const statusId = useId();
    const defaultCoverCaptionId = useId();
    const coverHintId = useId();
    const isGroupOwner = group.role === 'OWNER';

    // ── The card head: "Changes save automatically", "Saving…", then "Saved" for a moment ──
    const [isSavedShown, setIsSavedShown] = useState(false);
    const savedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => () => clearTimeout(savedTimerRef.current), []);

    const onSaved = useCallback(() => {
        clearTimeout(savedTimerRef.current);
        setIsSavedShown(true);
        savedTimerRef.current = setTimeout(() => setIsSavedShown(false), SAVED_VISIBLE_MS);
    }, []);

    // A refusal (offline, an ended session) keeps its own toast; any other failure shows its
    // message under the field.
    const onSaveFailed = (error: unknown, showError: (message: string) => void): void => {
        if (error instanceof GroupWriteRefusedError) {
            toastGroupWriteError(error, t('toasts:group.updateError'));
            return;
        }
        showError(resolveApiErrorMessageFromError(error, t('toasts:group.updateError')));
    };

    // ── Name: the typed text until it is saved; the group's name otherwise ──
    const [nameDraft, setNameDraft] = useState<string | null>(null);
    const [nameSaveError, setNameSaveError] = useState<string>();
    const [isNameSubmitted, setIsNameSubmitted] = useState(false);
    const name = nameDraft ?? group.name;

    const saveName = () => {
        if (nameDraft === null) {
            return;
        }
        const trimmedName = nameDraft.trim();

        setIsNameSubmitted(true);
        if (isUpdateBlocked) {
            return;
        }
        if (!trimmedName) {
            // The required error shows; nothing is sent.
            return;
        }
        if (trimmedName === group.name) {
            setNameDraft(null);
            return;
        }
        const sentDraft = nameDraft;

        setNameSaveError(undefined);
        void updateGroup({ groupId: group.id, groupName: trimmedName }).then(
            () => {
                setNameDraft(draft => (draft === sentDraft ? null : draft));
                onSaved();
            },
            (error: unknown) => onSaveFailed(error, setNameSaveError),
        );
    };

    // ── Description: as the name; it may be empty ──
    const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
    const [descriptionSaveError, setDescriptionSaveError] = useState<string>();
    const savedDescription = group.description ?? '';
    const description = descriptionDraft ?? savedDescription;

    const saveDescription = () => {
        if (descriptionDraft === null) {
            return;
        }
        const trimmedDescription = descriptionDraft.trim();

        if (isUpdateBlocked) {
            return;
        }
        if (trimmedDescription === savedDescription) {
            setDescriptionDraft(null);
            return;
        }
        const sentDraft = descriptionDraft;

        setDescriptionSaveError(undefined);
        void updateGroup({ groupId: group.id, groupDescription: trimmedDescription }).then(
            () => {
                setDescriptionDraft(draft => (draft === sentDraft ? null : draft));
                onSaved();
            },
            (error: unknown) => onSaveFailed(error, setDescriptionSaveError),
        );
    };

    // ── Type (GRP-025): saved at once; shown as picked while it saves ──
    const [pendingType, setPendingType] = useState<GroupType>();
    const [typeSaveError, setTypeSaveError] = useState<string>();
    const shownType = pendingType ?? group.type;
    const typeItems = GROUP_TYPES.map(type => ({
        value: type,
        label: t(`group:types.${GROUP_TYPE_KEYS[type]}`),
    }));

    const onTypeChange = (value: string) => {
        const type = GROUP_TYPES.find(groupType => groupType === value);

        if (!type || type === shownType) {
            return;
        }
        const clearPending = () =>
            setPendingType(pending => (pending === type ? undefined : pending));

        setTypeSaveError(undefined);
        setPendingType(type);
        void updateGroup({ groupId: group.id, groupType: type }).then(
            () => {
                clearPending();
                onSaved();
            },
            (error: unknown) => {
                clearPending();
                onSaveFailed(error, setTypeSaveError);
            },
        );
    };

    // ── Cover (GRP-022): a picked photo uploads at once; the API has no cover delete ──
    const [coverPick, setCoverPick] = useState<CoverPick>();
    const [coverProgress, setCoverProgress] = useState(0);
    const coverPickRef = useRef<CoverPick | undefined>(undefined);

    useEffect(
        () => () => {
            if (coverPickRef.current) {
                URL.revokeObjectURL(coverPickRef.current.previewUrl);
            }
        },
        [],
    );

    const replaceCoverPick = (next?: CoverPick) => {
        const current = coverPickRef.current;

        if (current && current.previewUrl !== next?.previewUrl) {
            URL.revokeObjectURL(current.previewUrl);
        }
        coverPickRef.current = next;
        setCoverPick(next);
    };

    const uploadCover = (pick: CoverPick) => {
        replaceCoverPick({ file: pick.file, previewUrl: pick.previewUrl });
        setCoverProgress(0);
        void uploadGroupCover({
            groupId: group.id,
            file: pick.file,
            onProgress: setCoverProgress,
        }).then(
            () => {
                if (coverPickRef.current?.file === pick.file) {
                    replaceCoverPick(undefined);
                }
                onSaved();
            },
            (error: unknown) => {
                if (coverPickRef.current?.file !== pick.file) {
                    return;
                }
                if (error instanceof GroupWriteRefusedError) {
                    toastGroupWriteError(error, t('group:page.settings.form.coverError'));
                    replaceCoverPick(undefined);
                    return;
                }
                replaceCoverPick({ ...pick, error: t('group:page.settings.form.coverError') });
            },
        );
    };

    const onCoverFileSelect = (file: File | null) => {
        if (isUploadingCover) {
            return;
        }
        if (!file) {
            // The file check failed: the field says why; nothing is uploaded.
            replaceCoverPick(undefined);
            return;
        }
        uploadCover({ file, previewUrl: URL.createObjectURL(file) });
    };

    const coverUrl = coverPick?.previewUrl ?? (group.coverUrl || undefined);

    // A field that holds text not saved yet (or a failed save): the head drops its check mark.
    const hasUnsavedChange =
        nameDraft !== null ||
        descriptionDraft !== null ||
        nameSaveError !== undefined ||
        descriptionSaveError !== undefined ||
        typeSaveError !== undefined ||
        coverPick?.error !== undefined;
    const blockedReasonId = isUpdateBlocked ? statusId : undefined;
    let status = t('group:page.settings.form.autosave');

    if (isUpdateBlocked) {
        status = t('common:outbox.onlineRequired');
    } else if (isUpdating || isUploadingCover) {
        status = t('group:page.settings.form.saving');
    } else if (isSavedShown) {
        status = t('group:page.settings.form.saved');
    }
    const isStatusChecked =
        !isUpdateBlocked && !isUpdating && !isUploadingCover && !hasUnsavedChange;

    return (
        <div className={styles.form}>
            <section className={styles.card} aria-labelledby={groupHeadingId}>
                <div className={styles.head}>
                    <h2 id={groupHeadingId} className={styles.title}>
                        {t('group:page.settings.form.groupCard')}
                    </h2>
                    <span id={statusId} className={styles.status} role="status">
                        {isStatusChecked && <CheckIcon className={styles.statusIcon} aria-hidden />}
                        {status}
                    </span>
                </div>

                <div className={styles.row}>
                    <TextField
                        labelPlacement="side"
                        label={t('group:page.settings.form.nameLabel')}
                        hint={t('group:page.settings.form.nameHint')}
                        value={name}
                        maxLength={GROUP_NAME_MAX_LENGTH}
                        hasCounter={false}
                        required
                        error={
                            nameSaveError ??
                            (name.trim() ? undefined : t('group:modal.fields.nameRequired'))
                        }
                        isSubmitAttempted={isNameSubmitted}
                        readOnly={isUpdateBlocked}
                        describedBy={blockedReasonId}
                        onChange={event => {
                            setNameDraft(event.target.value);
                            setNameSaveError(undefined);
                        }}
                        onKeyDown={event => {
                            if (isSaveKey(event)) {
                                event.preventDefault();
                                saveName();
                            }
                        }}
                        onBlur={saveName}
                    />
                </div>

                <div className={styles.row}>
                    <TextArea
                        labelPlacement="side"
                        label={t('common:fields.description')}
                        hint={t('group:page.settings.form.descriptionHint')}
                        value={description}
                        maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
                        placeholder={t('group:modal.fields.descriptionPlaceholder')}
                        error={descriptionSaveError}
                        isErrorVisible={descriptionSaveError !== undefined}
                        readOnly={isUpdateBlocked}
                        describedBy={blockedReasonId}
                        onChange={event => {
                            setDescriptionDraft(event.target.value);
                            setDescriptionSaveError(undefined);
                        }}
                        onKeyDown={event => {
                            // Enter saves; Shift+Enter starts a new line.
                            if (isSaveKey(event)) {
                                event.preventDefault();
                                saveDescription();
                            }
                        }}
                        onBlur={saveDescription}
                    />
                </div>

                <div className={styles.row}>
                    <Field
                        labelPlacement="side"
                        label={t('group:modal.type.editLabel')}
                        hint={t('group:modal.type.editNote')}
                        error={typeSaveError}
                        describedBy={blockedReasonId}
                    >
                        {control => (
                            <Select
                                id={control.id}
                                aria-describedby={control['aria-describedby']}
                                isInvalid={control['aria-invalid']}
                                size="3"
                                triggerClassName={styles.select}
                                items={typeItems}
                                value={shownType}
                                isDisabled={isUpdateBlocked}
                                onChange={onTypeChange}
                            />
                        )}
                    </Field>
                </div>

                <div className={cx(styles.row, styles.sideRow)}>
                    <div className={styles.sideLabel}>
                        <span className={styles.label}>
                            {t('group:page.settings.form.coverLabel')}
                        </span>
                        <span id={coverHintId} className={styles.hint}>
                            {t('group:page.settings.form.coverHint')}
                        </span>
                    </div>
                    <div className={styles.cover}>
                        <PhotoField
                            label={t('group:page.settings.form.coverLabel')}
                            isLabelHidden
                            describedBy={coverHintId}
                            previewUrl={coverUrl}
                            previewAlt={t('group:modal.cover.previewLabel')}
                            emptyArtDescriptionId={defaultCoverCaptionId}
                            // GRP-019: without a cover, the default cover of the shown type.
                            emptyArt={coverUrl ? undefined : <DefaultGroupCover type={shownType} />}
                            isUploading={isUploadingCover}
                            progress={coverProgress}
                            error={coverPick?.error}
                            onRetry={coverPick ? () => uploadCover(coverPick) : undefined}
                            unavailableReasonId={isCoverBlocked ? statusId : undefined}
                            onFileSelect={onCoverFileSelect}
                            // Only a photo whose upload failed can be dropped: the API has no
                            // delete for a saved cover (GRP-021).
                            onRemove={
                                coverPick?.error ? () => replaceCoverPick(undefined) : undefined
                            }
                        />
                        {!coverUrl && (
                            <p id={defaultCoverCaptionId} className={styles.hint}>
                                {t('group:modal.cover.defaultCaption', {
                                    type: t(`group:types.${GROUP_TYPE_KEYS[shownType]}`),
                                })}
                            </p>
                        )}
                    </div>
                </div>

                <List className={styles.list}>
                    <GroupSimplifyDebtsRow group={group} onSaved={onSaved} pendingStatus="own" />
                </List>
            </section>

            <section className={cx(styles.card, styles.danger)} aria-labelledby={dangerHeadingId}>
                <div className={styles.head}>
                    <h2 id={dangerHeadingId} className={cx(styles.title, styles.dangerTitle)}>
                        {t('group:page.settings.form.dangerZone')}
                    </h2>
                </div>

                <div className={styles.dangerRow}>
                    <span className={styles.dangerText}>
                        <span className={styles.label}>{t('common:buttons.leaveGroup')}</span>
                        <span className={styles.hint}>
                            {t('group:page.settings.form.leaveHint', { name: group.name })}
                        </span>
                    </span>
                    <LeaveGroupAlertDialog group={group}>
                        <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupLeave}>
                            <Button
                                variant="tertiary"
                                size="sm"
                                className={styles.outlinedDanger}
                                leadingIcon={<LogOutIcon />}
                            >
                                {t('common:buttons.leaveGroup')}
                            </Button>
                        </OnlineOnly>
                    </LeaveGroupAlertDialog>
                </div>

                {isGroupOwner && (
                    <div className={styles.dangerRow}>
                        <span className={styles.dangerText}>
                            <span className={styles.label}>
                                {t('group:page.settings.form.deleteGroup')}
                            </span>
                            <span className={styles.hint}>
                                {t('group:page.settings.form.deleteHint', { name: group.name })}
                            </span>
                        </span>
                        <RemoveGroupAlertDialog group={group}>
                            <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupDelete}>
                                <Button
                                    variant="destructive"
                                    size="sm"
                                    leadingIcon={<Trash2Icon />}
                                >
                                    {t('group:page.settings.form.deleteGroup')}
                                </Button>
                            </OnlineOnly>
                        </RemoveGroupAlertDialog>
                    </div>
                )}
            </section>
        </div>
    );
};

export { GroupSettingsForm };
