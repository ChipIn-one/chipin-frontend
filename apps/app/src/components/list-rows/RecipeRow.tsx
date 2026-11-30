import type { MouseEventHandler, ReactNode } from 'react';

import { ListRow, type ListRowContentProps } from 'basics/list';

interface RecipeLinkTarget {
    to: string;
    onClick?: never;
}

interface RecipeButtonTarget {
    onClick: MouseEventHandler<HTMLButtonElement>;
    to?: never;
}

interface RecipeStaticTarget {
    to?: never;
    onClick?: never;
}

/** Where a recipe row goes: a route (`to`), an action (`onClick`) or nowhere (a static row). */
type RecipeTargetProps = RecipeLinkTarget | RecipeButtonTarget | RecipeStaticTarget;

/**
 * The target of a recipe whose `Key` prop holds controls (a button, a menu): a control never sits
 * inside a link or a button, so a row with `to` or `onClick` has no `Key`, and a row with `Key` is
 * static.
 */
type RecipeTargetOrControls<Key extends string> =
    | ((RecipeLinkTarget | RecipeButtonTarget) & Partial<Record<Key, never>>)
    | (RecipeStaticTarget & Partial<Record<Key, ReactNode>>);

interface RecipeRowProps extends ListRowContentProps {
    to?: string;
    onClick?: MouseEventHandler<HTMLButtonElement>;
}

/** The ListRow element of a recipe: a router link, a button or a static row; always 64 high. */
const RecipeRow = ({ to, onClick, ...content }: RecipeRowProps) => {
    if (to !== undefined) {
        return <ListRow {...content} height="double" as="link" to={to} />;
    }

    if (onClick) {
        return <ListRow {...content} height="double" as="button" onClick={onClick} />;
    }

    return <ListRow {...content} height="double" />;
};

export { RecipeRow, type RecipeTargetOrControls, type RecipeTargetProps };
