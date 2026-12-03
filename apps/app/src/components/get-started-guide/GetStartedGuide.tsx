import { type ReactNode, useId } from 'react';
import { CheckIcon, ChevronRightIcon } from 'lucide-react';
import { VisuallyHidden } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';

import { Card } from 'basics/card';

import {
    GET_STARTED_STEP_COUNT,
    type GetStartedProgress,
    type GetStartedStep,
} from './getStartedProgress';

import styles from './GetStartedGuide.module.css';

type StepState = 'done' | 'current' | 'upcoming';

const STEPS: readonly { step: GetStartedStep; key: string }[] = [
    { step: 1, key: 'createGroup' },
    { step: 2, key: 'invite' },
    { step: 3, key: 'firstExpense' },
];

interface GetStartedGuideProps {
    /** Steps done (`getStartedProgress`): the next step is the current one. */
    progress: GetStartedProgress;
    /** The current step's action (Home: Create group; a group: share, add the expense). */
    onCurrentStep?: () => void;
    /** A status line under a step, inside a group ("Link shared, waiting for someone to join"). */
    statuses?: Partial<Record<GetStartedStep, string>>;
    /** A footer row inside the card under a divider (desktop Home: Invite a friend). */
    footer?: ReactNode;
    /** The heading level of "Get started" under the screen title. */
    titleAs?: 'h2' | 'h3';
    className?: string;
}

const stepState = (step: GetStartedStep, progress: GetStartedProgress): StepState => {
    if (step <= progress) {
        return 'done';
    }

    return step === progress + 1 ? 'current' : 'upcoming';
};

/**
 * The Get started guide (#1180): a vertical stepper in a card, "Get started" and "N of 3" on top,
 * three steps (Create a group, Invite people, Add the first expense) with their descriptions. A
 * marker per step (done: accent fill and check; current: accent ring; upcoming: muted ring) joined
 * by a 2 px connector, accent after a done step. An ordered list: the markers are hidden, each
 * step's state is read as text and the current step has `aria-current="step"`; with
 * `onCurrentStep` the current step is a button. It never moves the focus.
 * M3: vertical stepper (list with a leading indicator) in a card; iOS: inset grouped list with
 * leading status icons.
 */
const GetStartedGuide = ({
    progress,
    onCurrentStep,
    statuses,
    footer,
    titleAs: Title = 'h2',
    className,
}: GetStartedGuideProps) => {
    const { t } = useTranslation('dashboard');
    const titleId = useId();

    return (
        <Card
            as="section"
            aria-labelledby={titleId}
            className={cx(styles.root, className)}
            data-testid="get-started-guide"
            data-progress={progress}
        >
            <div className={styles.header}>
                <Title id={titleId} className={styles.title}>
                    {t('getStarted.title')}
                </Title>
                <span className={styles.count}>
                    {t('getStarted.progress', { done: progress, total: GET_STARTED_STEP_COUNT })}
                </span>
            </div>
            <ol className={styles.steps}>
                {STEPS.map(({ step, key }) => {
                    const state = stepState(step, progress);
                    const status = statuses?.[step];
                    const content = (
                        <span className={styles.text}>
                            <span className={styles.stepTitle}>
                                {t(`getStarted.steps.${key}.title`)}
                            </span>
                            <span className={styles.description}>
                                {t(`getStarted.steps.${key}.description`)}
                            </span>
                            {status ? <span className={styles.status}>{status}</span> : null}
                            <VisuallyHidden.Root>
                                {t(`getStarted.state.${state}`)}
                            </VisuallyHidden.Root>
                        </span>
                    );

                    return (
                        <li
                            key={step}
                            className={styles.step}
                            data-state={state}
                            aria-current={state === 'current' ? 'step' : undefined}
                        >
                            <span className={styles.rail} aria-hidden="true">
                                <span className={styles.marker}>
                                    {state === 'done' ? <CheckIcon /> : step}
                                </span>
                                <span className={styles.line} />
                            </span>
                            {state === 'current' && onCurrentStep ? (
                                <button
                                    type="button"
                                    className={styles.body}
                                    onClick={onCurrentStep}
                                >
                                    {content}
                                    <ChevronRightIcon className={styles.chevron} aria-hidden />
                                </button>
                            ) : (
                                <div className={styles.body}>{content}</div>
                            )}
                        </li>
                    );
                })}
            </ol>
            {footer ? <div className={styles.footer}>{footer}</div> : null}
        </Card>
    );
};

export { GetStartedGuide, type GetStartedGuideProps };
