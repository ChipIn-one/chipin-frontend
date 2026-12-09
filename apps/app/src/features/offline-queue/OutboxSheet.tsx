import { PROP_COLOR } from '@chipin/tokens/theme';
import { Card, Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import type { OutboxOverlay } from 'entities/ledger';
import { useOutboxSheetStore } from 'store/outboxSheetStore';

import { Banner } from 'basics/banner';
import { Sheet } from 'basics/overlays';

import { ConflictDraftRow } from './ConflictDraftRow';
import { OutboxItemRow } from './OutboxItemRow';

interface Props {
    overlay: OutboxOverlay;
}

/**
 * `OutboxSheet` (spec 03 §2.5): the ops saved on this device and not answered yet, in one list
 * with the problems first (#1140): the conflict drafts (§2.6) with "Open my changes" and "Discard
 * my changes", failed ops with their badge and action (Send anyway, Retry, Add as new), pending
 * ones; an op being sent offers no Discard. A Sheet on phone, a 480 Dialog from `sm` (#1010).
 */
export const OutboxSheet = ({ overlay }: Props) => {
    const { t } = useTranslation('common');
    const isOpen = useOutboxSheetStore(state => state.isOpen);
    const setIsOpen = useOutboxSheetStore(state => state.setIsOpen);
    const { pending, failed, conflictDrafts, unreadableCount, isStorageNotPersisted } = overlay;

    return (
        <Sheet
            open={isOpen}
            onOpenChange={setIsOpen}
            title={t('outbox.title')}
            description={t('outbox.description')}
        >
            <Flex direction="column" gap="4">
                {isStorageNotPersisted && (
                    <Banner variant="warning" role="none">
                        {t('outbox.storageNotPersisted')}
                    </Banner>
                )}
                {unreadableCount > 0 && (
                    <Card size="1">
                        <Text size="1" color={PROP_COLOR.neutral}>
                            {t('outbox.unreadable', { count: unreadableCount })}
                        </Text>
                    </Card>
                )}
                {pending.length === 0 &&
                    failed.length === 0 &&
                    conflictDrafts.length === 0 &&
                    unreadableCount === 0 && (
                        <Text color={PROP_COLOR.neutral}>{t('outbox.empty')}</Text>
                    )}
                {/* #1140: one flat list, the problems first (conflict drafts, failed ops). */}
                {conflictDrafts.length + failed.length + pending.length > 0 && (
                    <Flex direction="column" gap="2" role="list">
                        {conflictDrafts.map(item => (
                            <div key={item.entryId} role="listitem">
                                <ConflictDraftRow item={item} />
                            </div>
                        ))}
                        {failed.map(item => (
                            <OutboxItemRow key={item.opId} item={item} />
                        ))}
                        {pending.map(item => (
                            <OutboxItemRow key={item.opId} item={item} />
                        ))}
                    </Flex>
                )}
            </Flex>
        </Sheet>
    );
};
