import { useTranslation } from 'react-i18next';

import type { KnownUser } from 'entities/users';

import { List, ListSection, SectionHeader } from 'basics/list';
import { FriendRow } from 'components/list-rows';

import { FriendActionsDropdown } from './FriendActionsDropdown';

interface Props {
    friends: readonly KnownUser[];
}

/** Friends with no open balance, under a "Settled up" header. */
const SettledUpCard = ({ friends }: Props) => {
    const { t } = useTranslation('common');

    return (
        <ListSection>
            <SectionHeader title={t('balances.settledUp')} />
            <List dividerInset="leading">
                {friends.map(friend => (
                    <FriendRow
                        key={friend.user.id}
                        user={friend.user}
                        actions={<FriendActionsDropdown friend={friend} />}
                    />
                ))}
            </List>
        </ListSection>
    );
};

export { SettledUpCard };
