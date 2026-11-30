import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { cx } from 'helpers/cx';

import styles from './Card.module.css';

interface CardOwnProps {
    children?: ReactNode;
    className?: string;
}

type OwnedProps = keyof CardOwnProps | 'as';

type StaticCardProps = CardOwnProps & { as?: 'div' | 'section' | 'article' } & Omit<
        ComponentPropsWithRef<'div'>,
        OwnedProps
    >;
type ButtonCardProps = CardOwnProps & { as: 'button' } & Omit<
        ComponentPropsWithRef<'button'>,
        OwnedProps
    >;
type LinkCardProps = CardOwnProps & { as: 'link' } & Omit<
        ComponentPropsWithRef<typeof Link>,
        OwnedProps
    >;

/**
 * `div`, `section` or `article` (static), `button` (the whole card is an action) or `link` (the
 * whole card is a router `Link` with `to`).
 */
type CardProps = StaticCardProps | ButtonCardProps | LinkCardProps;

/**
 * The ChipIn card (#1012): card surface, radius-card, no border, padding 16, on the grey page.
 * Interactive (`button`, `link`): the whole card is the target, at least 48 high; hover fill only
 * under `(hover: hover)`, pressed fill on `:active`, focus ring inset. The fills are painted on
 * the element itself, so they are always visible. Never put a card inside a card.
 */
const Card = (props: CardProps) => {
    if (props.as === 'button') {
        const { as: _as, className, children, ...buttonProps } = props;

        return (
            <button
                type="button"
                {...buttonProps}
                className={cx(styles.card, styles.interactive, className)}
            >
                {children}
            </button>
        );
    }

    if (props.as === 'link') {
        const { as: _as, className, children, ...linkProps } = props;

        return (
            <Link {...linkProps} className={cx(styles.card, styles.interactive, className)}>
                {children}
            </Link>
        );
    }

    const { as: Element = 'div', className, children, ...elementProps } = props;

    return (
        <Element {...elementProps} className={cx(styles.card, className)}>
            {children}
        </Element>
    );
};

export { Card, type CardProps };
