import { useId, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text, VisuallyHidden } from '@radix-ui/themes';
import { UserPenIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import type { GroupActivityEvent, GroupFieldChange } from 'entities/activity';
import { isUserTime24H } from 'entities/users';
import { formatActivityDateTime } from 'helpers/time';
import { useGroupsList } from 'hooks/useGroupsList';
import { useUserSetting } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { Image } from 'basics/Image';
import { List, ListSection, SectionHeader } from 'basics/list';

import { FullActivityFeedContext } from '../activity-event/ActivityFeedContext';
import { EventIcon } from '../activity-event/EventIcon';

import styles from './GroupUpdatedDetails.module.css';

interface Props {
    event: GroupActivityEvent;
}

type Translate = ReturnType<typeof useTranslation>['t'];

const FIELD_LABEL_KEYS: Record<GroupFieldChange['field'], string> = {
    name: 'activity:event.groupChange.name',
    emoji: 'activity:event.groupChange.emoji',
    description: 'activity:event.groupChange.description',
    // The same words as the group form and the group settings switch.
    cover: 'group:modal.cover.label',
    simplifyDebts: 'group:page.settings.simplifyDebtsTitle',
};

const COVER_KEYS = {
    added: 'activity:event.groupChange.coverAdded',
    changed: 'activity:event.groupChange.coverChanged',
    removed: 'activity:event.groupChange.coverRemoved',
} as const;

/** One side of a change: the value, or a muted dash read as "empty". */
const ChangeValue = ({ value, t }: { value: string | null; t: Translate }) =>
    value === null ? (
        <>
            <span className={styles.empty} aria-hidden="true">
                {t('activity:event.groupChange.emptyMark')}
            </span>
            <VisuallyHidden>{t('activity:event.groupChange.empty')}</VisuallyHidden>
        </>
    ) : (
        <>{value}</>
    );

const toTexts = (change: GroupFieldChange, t: Translate): [string | null, string | null] | null => {
    switch (change.field) {
        case 'name':
        case 'emoji':
        case 'description':
            return [change.oldValue, change.newValue];
        case 'simplifyDebts': {
            const toLabel = (isOn: boolean) =>
                t(isOn ? 'activity:event.groupChange.on' : 'activity:event.groupChange.off');

            return [toLabel(change.oldValue), toLabel(change.newValue)];
        }
        case 'cover':
            return null;
    }
};

type CoverFieldChange = Extract<GroupFieldChange, { field: 'cover' }>;

/** A cover change: the new cover's 40 thumbnail (none once removed) and Added / Changed / Removed. */
const CoverChange = ({ change, t }: { change: CoverFieldChange; t: Translate }) => {
    // A picture that fails to load (gone, offline) leaves the words alone, never a broken image.
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const newUrl = change.change === 'removed' ? null : change.newUrl;

    return (
        <span className={styles.cover}>
            {newUrl && newUrl !== failedUrl ? (
                <span className={styles.coverThumb}>
                    <Image
                        className={styles.coverImage}
                        src={newUrl}
                        alt={t('activity:event.groupChange.newCover')}
                        width="100%"
                        height="100%"
                        hasSkeleton={false}
                        fallback={null}
                        onError={() => setFailedUrl(newUrl)}
                    />
                </span>
            ) : null}
            <span className={styles.newValue}>{t(COVER_KEYS[change.change])}</span>
        </span>
    );
};

const ChangeItem = ({ change, t }: { change: GroupFieldChange; t: Translate }) => {
    const texts = toTexts(change, t);

    return (
        <div role="listitem" className={styles.item}>
            <span className={styles.field}>{t(FIELD_LABEL_KEYS[change.field])}</span>
            {texts ? (
                <dl className={styles.values}>
                    <dt className={styles.key}>{t('activity:event.groupChange.was')}</dt>
                    <dd className={styles.oldValue}>
                        <ChangeValue value={texts[0]} t={t} />
                    </dd>
                    <dt className={styles.key}>{t('activity:event.groupChange.now')}</dt>
                    <dd className={styles.newValue}>
                        <ChangeValue value={texts[1]} t={t} />
                    </dd>
                </dl>
            ) : null}
            {change.field === 'cover' ? <CoverChange change={change} t={t} /> : null}
        </div>
    );
};

/**
 * The event screen of a `GROUP_UPDATED` event (ACT-042, #1139): who updated which group and when,
 * then one item per shown change with its full old and new value, and "Open group".
 */
const GroupUpdatedDetails = ({ event }: Props) => {
    const { t, i18n } = useTranslation(['activity', 'group']);
    const isTime24H = useUserSetting(isUserTime24H);
    const listTitleId = useId();
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const changes = event.metadata.changes ?? [];
    const { groups, hasMore } = useGroupsList();
    // ACT-042: a group missing from the user's whole loaded list (deleted, or the user left) has
    // no page to open. Read from the groups list query, no read of the group itself; until the
    // list is known, or while more pages exist, Open group stays.
    const isGroupGone =
        groups !== undefined &&
        !hasMore &&
        !groups.some(group => group.id === event.metadata.groupId);

    return (
        <Flex direction="column" gap="5">
            <Flex gap="4" align="start" className={styles.header}>
                {/* The actor badge on the icon corner, as in the feed row (#1139, #1290). The provider
                    wraps only EventIcon: it switches on the feed's actor badge here and nothing else. */}
                <FullActivityFeedContext.Provider value>
                    <EventIcon event={event} isActorInText>
                        <Avatar
                            size="4"
                            variant="soft"
                            color={PROP_COLOR.info}
                            fallback={<UserPenIcon size={20} />}
                        />
                    </EventIcon>
                </FullActivityFeedContext.Provider>
                <Flex direction="column" gap="1" minWidth="0">
                    <Text size="3" as="p" className={styles.sentence}>
                        <Text size="3" as="span" weight="medium">
                            {event.actorSnapshot.displayName}
                        </Text>{' '}
                        <Text size="3" as="span" color={PROP_COLOR.neutral}>
                            {t('activity:event.groupUpdatedMiddleText')}
                        </Text>{' '}
                        <Text size="3" as="span" weight="medium">
                            {event.metadata.groupName}
                        </Text>
                    </Text>
                    <Text size="2" color={PROP_COLOR.neutral} as="p">
                        {formatActivityDateTime(event.createdAt, locale, isTime24H)}
                    </Text>
                </Flex>
            </Flex>

            {changes.length > 0 ? (
                <ListSection>
                    <SectionHeader
                        id={listTitleId}
                        title={t('activity:event.groupChange.listLabel')}
                    />
                    <List role="list" aria-labelledby={listTitleId}>
                        {changes.map(change => (
                            <ChangeItem key={change.field} change={change} t={t} />
                        ))}
                    </List>
                </ListSection>
            ) : null}

            {isGroupGone ? null : (
                <Button variant="secondary" fullWidth asChild>
                    <Link to={`${ROUTES.GROUP}/${event.metadata.groupId}`}>
                        {t('activity:event.openGroup')}
                    </Link>
                </Button>
            )}
        </Flex>
    );
};

export { GroupUpdatedDetails };
