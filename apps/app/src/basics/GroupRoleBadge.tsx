import { PROP_COLOR } from '@chipin/tokens/theme';
import { Badge } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

interface Props {
    isOwner: boolean;
}

/** The neutral soft "Owner" badge (#1008, Comp-Lists badges); nothing for other members. */
const GroupRoleBadge = ({ isOwner }: Props) => {
    const { t } = useTranslation('common');

    if (!isOwner) {
        return null;
    }

    return (
        <Badge size="1" color={PROP_COLOR.neutral} variant="soft">
            {t('roles.owner')}
        </Badge>
    );
};

export { GroupRoleBadge };
