import {
    type ComponentType,
    type ReactNode,
    type SVGProps,
    useEffect,
    useId,
    useRef,
    useState,
} from 'react';
// The #763 scenes (docs/design-system/illustrations.md), inline (svgr) so their `--cp-*` roles
// switch with the theme; `viewBox` 240 x 180. Stand-ins until the "Chip pays the bill" scene exists.
import EmptyArt from '@chipin/tokens/assets/illustrations/illus-cast-empty.svg?react';
import InviteArt from '@chipin/tokens/assets/illustrations/illus-cast-invite.svg?react';
import SettleArt from '@chipin/tokens/assets/illustrations/illus-duo-settle.svg?react';
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import { useIsDesktop } from 'hooks/common';
import { currencyCode, minorUnits, parseMoneyInput } from 'shared/money';

import { Amount } from 'basics';
import { Button, IconButton } from 'basics/buttons';
import { List, ListRow } from 'basics/list';
import { ModeLogotype } from 'components/mode-logotype';

import styles from './FirstRun.module.css';

/** p140-Phone c-e: the scenes are 248 x 186 on a phone; p140-Desktop b: 200 x 150 in a card. */
const PHONE_ART = { width: 248, height: 186 } as const;
const DESKTOP_ART = { width: 200, height: 150 } as const;

const EUR = currencyCode('EUR');

/** An example amount in euros (the cards' examples only, never user data). */
const ExampleAmount = ({ euros }: { euros: string }) => {
    const money = parseMoneyInput(euros, EUR);

    return money ? (
        <Amount money={money} tokenCode={money.currency} precision={minorUnits(EUR)} />
    ) : null;
};

type CardKey = 'paid' | 'share' | 'net';

interface CardDef {
    key: CardKey;
    Art: ComponentType<SVGProps<SVGSVGElement>>;
}

const CARDS: readonly CardDef[] = [
    { key: 'paid', Art: EmptyArt },
    { key: 'share', Art: InviteArt },
    { key: 'net', Art: SettleArt },
];

/** The tiny example of a card (p140-Phone c-e): its own list below the text, away from the art. */
const CardExample = ({ card }: { card: CardKey }) => {
    const { t } = useTranslation('dashboard');
    const names = {
        anna: t('firstRun.how.example.anna'),
        ben: t('firstRun.how.example.ben'),
        cat: t('firstRun.how.example.cat'),
    };

    if (card === 'paid') {
        return (
            <List>
                <ListRow
                    title={t('firstRun.how.example.dinner')}
                    description={t('firstRun.how.example.paidBy', { name: names.anna })}
                    trailing={<ExampleAmount euros="60" />}
                />
                <div className={styles.exampleNote}>{t('firstRun.how.paid.note')}</div>
            </List>
        );
    }
    if (card === 'share') {
        return (
            <List>
                <ListRow
                    title={t('firstRun.how.example.dinner')}
                    description={t('firstRun.how.example.splitEqually')}
                    trailing={<ExampleAmount euros="60" />}
                />
                {[names.anna, names.ben, names.cat].map(name => (
                    <ListRow
                        key={name}
                        titleWeight="regular"
                        title={name}
                        trailing={<ExampleAmount euros="20" />}
                    />
                ))}
                <div className={styles.exampleNote}>{t('firstRun.how.share.note')}</div>
            </List>
        );
    }
    return (
        <List>
            <ListRow
                titleWeight="regular"
                title={t('firstRun.how.example.dinner')}
                description={t('firstRun.how.example.paidByShared', { name: names.anna })}
                trailing={<ExampleAmount euros="60" />}
            />
            <ListRow
                titleWeight="regular"
                title={t('firstRun.how.example.taxi')}
                description={t('firstRun.how.example.paidByShared', { name: names.ben })}
                trailing={<ExampleAmount euros="30" />}
            />
            <ListRow
                className={styles.result}
                leading={<ArrowRightIcon size={16} aria-hidden="true" />}
                title={t('firstRun.how.example.pays', { from: names.cat, to: names.anna })}
                trailing={<ExampleAmount euros="30" />}
            />
            <div className={styles.exampleNote}>{t('firstRun.how.net.note')}</div>
        </List>
    );
};

interface Props {
    /** Skip or Start: step 2 ends, the page the sign-in leads to opens (KB USR-111). */
    onDone: () => void;
}

/** "1 of 3": the visible step label of a card. */
const useStepLabel = () => {
    const { t } = useTranslation('dashboard');

    return (index: number): string =>
        t('firstRun.how.step', { current: index + 1, total: CARDS.length });
};

/**
 * KB USR-115/USR-116 (#140, p140-Phone c-e, p140-Desktop b): step 2 of the first-run onboarding,
 * "How ChipIn works", shown right after step 1 is saved and never again. Three cards: who paid,
 * who shares (independent of who paid, EXP-003), and how ChipIn nets the debts (SMP-001). Below
 * `lg` (DSH-029) a pager: one card per page, a page indicator, Skip, Next as the only primary and
 * Start on the last page. From `lg` one page with the three cards and one Start. The pictures are
 * decorative (hidden from assistive technology); nothing focuses a text field.
 */
const HowItWorksStep = ({ onDone }: Props) => {
    const { t } = useTranslation('dashboard');
    const isDesktop = useIsDesktop();
    const stepLabel = useStepLabel();
    const [page, setPage] = useState(0);
    const titleId = useId();
    // The focus moves to the card heading when step 2 opens (step 1's Continue unmounts) and on
    // every page change (Next and Back, which may themselves change or hide), never into a field.
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        headingRef.current?.focus();
    }, [page, isDesktop]);
    const skip = (
        <Button variant="tertiary" size="sm" onClick={onDone}>
            {t('firstRun.how.skip')}
        </Button>
    );

    if (isDesktop) {
        return (
            <div className={styles.screen} data-testid="first-run-how">
                <div className={styles.desktopTop}>
                    <ModeLogotype isSoloMode={false} isModeBadgeVisible={false} />
                    {skip}
                </div>
                <section className={styles.desktopHow} aria-labelledby={titleId}>
                    <div className={styles.head}>
                        <h1 id={titleId} ref={headingRef} tabIndex={-1} className={styles.title}>
                            {t('firstRun.how.title')}
                        </h1>
                        <p className={styles.lead}>{t('firstRun.how.lead')}</p>
                    </div>
                    <div className={styles.desktopGrid}>
                        {CARDS.map(({ key, Art }, index) => (
                            <section key={key} className={styles.desktopStep}>
                                <div className={styles.art}>
                                    <Art
                                        {...DESKTOP_ART}
                                        aria-hidden="true"
                                        focusable="false"
                                        data-testid="first-run-how-scene"
                                    />
                                </div>
                                <span className={styles.step}>{stepLabel(index)}</span>
                                <h2 className={styles.desktopStepTitle}>
                                    {t(`firstRun.how.${key}.title`)}
                                </h2>
                                <p className={styles.desktopStepText}>
                                    {t(`firstRun.how.${key}.text`)}
                                </p>
                                <CardExample card={key} />
                            </section>
                        ))}
                    </div>
                    <Button variant="primary" className={styles.desktopStart} onClick={onDone}>
                        {t('firstRun.how.start')}
                    </Button>
                </section>
            </div>
        );
    }

    const card = CARDS[page] ?? CARDS[0];
    const isLast = page === CARDS.length - 1;
    let pageContent: ReactNode = null;

    if (card) {
        const { key, Art } = card;

        pageContent = (
            <>
                <div className={styles.art}>
                    <Art
                        {...PHONE_ART}
                        aria-hidden="true"
                        focusable="false"
                        data-testid="first-run-how-scene"
                    />
                </div>
                <span className={styles.step}>{stepLabel(page)}</span>
                <h1 id={titleId} ref={headingRef} tabIndex={-1} className={styles.cardTitle}>
                    {t(`firstRun.how.${key}.title`)}
                </h1>
                <p className={styles.cardText}>{t(`firstRun.how.${key}.text`)}</p>
                <CardExample card={key} />
            </>
        );
    }

    return (
        <div className={styles.screen} data-testid="first-run-how">
            <div className={styles.topBar}>
                {/* Mounted on page 1 too (hidden, out of the tab order): the bar keeps its layout. */}
                <IconButton
                    variant="ghost"
                    aria-label={t('firstRun.how.back')}
                    className={cx(page === 0 && styles.hiddenControl)}
                    disabled={page === 0}
                    aria-hidden={page === 0 || undefined}
                    tabIndex={page === 0 ? -1 : undefined}
                    onClick={() => {
                        setPage(current => Math.max(current - 1, 0));
                    }}
                >
                    <ArrowLeftIcon />
                </IconButton>
                <span className={styles.topBarEnd}>{skip}</span>
            </div>
            <section className={styles.body} aria-labelledby={titleId}>
                {pageContent}
            </section>
            <div className={styles.actions}>
                <div className={styles.dots} aria-hidden="true">
                    {CARDS.map(({ key }, index) => (
                        <span
                            key={key}
                            className={cx(styles.dot, index === page && styles.dotCurrent)}
                        />
                    ))}
                </div>
                <Button
                    variant="primary"
                    fullWidth
                    onClick={() => {
                        if (isLast) {
                            onDone();
                        } else {
                            setPage(current => current + 1);
                        }
                    }}
                >
                    {isLast ? t('firstRun.how.start') : t('firstRun.how.next')}
                </Button>
            </div>
        </div>
    );
};

export { HowItWorksStep };
