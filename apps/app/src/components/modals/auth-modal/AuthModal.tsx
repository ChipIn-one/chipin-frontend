import { isValidElement } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Heading, Text } from '@radix-ui/themes';
import { ShieldLockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Image } from 'basics/Image';
import { Sheet } from 'basics/overlays';
import { AuthButtons } from 'components/AuthButtons';

import SharedExpensesIllustration from 'assets/auth-shared-expenses.webp';

import styles from './AuthModal.module.css';

interface Props {
    children?: React.ReactNode;
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

const AuthModal = ({ children, isOpened, onOpenChange }: Props) => {
    const { t } = useTranslation('auth');

    const content = (
        <Flex direction="column" align="center" gap="5" height="100%">
            <Flex direction="column" align="center" gap="2" width="100%">
                <Flex
                    className={styles.illustrationPanel}
                    align="center"
                    justify="center"
                    width="100%"
                    p={{ initial: '2', sm: '3' }}
                    aria-hidden="true"
                >
                    <Image
                        className={styles.illustration}
                        src={SharedExpensesIllustration}
                        alt=""
                        width="100%"
                        height="auto"
                        decoding="async"
                    />
                </Flex>

                <Heading as="h2" size={{ initial: '7', sm: '8' }} align="center">
                    {t('modal.headlinePrimary')} <br />
                    <Text as="span" color={PROP_COLOR.accent}>
                        {t('modal.headlineAccent')}
                    </Text>
                </Heading>
            </Flex>

            <Flex
                direction="column"
                gap="3"
                width="100%"
                maxWidth="360px"
                mt={{ initial: 'auto', sm: '5' }}
                pt={{ initial: '5', sm: '0' }}
            >
                <AuthButtons />
                <Flex align="center" justify="center" gap="2">
                    <Text color={PROP_COLOR.neutral}>
                        <ShieldLockIcon size={14} />
                    </Text>
                    <Text size="1" color={PROP_COLOR.neutral} align="center">
                        {t('modal.trust')}
                    </Text>
                </Flex>
            </Flex>
        </Flex>
    );

    return (
        // Picking a sign-in provider (L7): a Sheet on phone, a 480 Dialog from `sm`.
        <Sheet
            trigger={isValidElement(children) ? children : undefined}
            title={t('modal.title')}
            description={t('modal.trust')}
            open={isOpened}
            onOpenChange={onOpenChange}
        >
            {content}
        </Sheet>
    );
};

export { AuthModal };
