import { render, screen } from '@testing-library/react';
import { InfoIcon } from 'lucide-react';
import { describe, expect, test } from 'vitest';

import { Button } from 'basics/buttons';

import { EmptyState } from './EmptyState';

const TITLE = 'Empty title';
const DESCRIPTION = 'Empty description';
const ACTION_LABEL = 'Action';
const SCENE_ID = 'scene';

describe('DSH-022 EmptyState', () => {
    test('page: the decorative art is hidden, then the title, one line and one action', () => {
        const { container } = render(
            <EmptyState
                variant="page"
                art={<svg data-testid={SCENE_ID} />}
                artSize="spot"
                title={TITLE}
                description={DESCRIPTION}
                action={<Button variant="secondary">{ACTION_LABEL}</Button>}
            />,
        );

        const root = container.querySelector('[data-empty-state="page"]');
        const art = screen.getByTestId(SCENE_ID).parentElement;

        expect(root?.getAttribute('data-art-size')).toBe('spot');
        expect(art?.getAttribute('aria-hidden')).toBe('true');
        expect(art?.getAttribute('data-size')).toBe('spot');
        // The title is text, not a heading: the screen keeps its own title.
        expect(screen.getByText(TITLE)).toBeTruthy();
        expect(screen.queryByRole('heading')).toBeNull();
        expect(screen.getByText(DESCRIPTION)).toBeTruthy();
        expect(root?.querySelectorAll('[data-empty-state-action] button')).toHaveLength(1);
    });

    test('page: a hero art takes the hero size', () => {
        const { container } = render(
            <EmptyState variant="page" art={<svg />} artSize="hero" title={TITLE} />,
        );

        expect(container.querySelector('[data-size="hero"]')?.getAttribute('aria-hidden')).toBe(
            'true',
        );
    });

    test('DSH-032 page: titleAs makes a section labelled by its heading, card art 300 x 225', () => {
        const { container } = render(
            <EmptyState
                variant="page"
                art={<svg />}
                artSize="card"
                contained
                titleAs="h3"
                title={TITLE}
                description={DESCRIPTION}
            />,
        );

        const section = screen.getByRole('region', { name: TITLE });

        expect(section.tagName).toBe('SECTION');
        expect(screen.getByRole('heading', { level: 3, name: TITLE })).toBeTruthy();
        expect(container.querySelector('[data-size="card"]')?.getAttribute('aria-hidden')).toBe(
            'true',
        );
    });

    test('page: without art and action it is the title only', () => {
        const { container } = render(<EmptyState variant="page" title={TITLE} />);

        expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
        expect(container.querySelector('[data-empty-state-action]')).toBeNull();
    });

    test('inline: a hidden 40 tile, one line and one tertiary action, no art', () => {
        const { container } = render(
            <EmptyState
                variant="inline"
                icon={<InfoIcon />}
                title={TITLE}
                action={
                    <Button variant="tertiary" size="sm">
                        {ACTION_LABEL}
                    </Button>
                }
            />,
        );

        const root = container.querySelector('[data-empty-state="inline"]');

        expect(root?.querySelector('[data-tone="neutral"]')?.getAttribute('aria-hidden')).toBe(
            'true',
        );
        expect(root?.querySelector('[data-size="spot"], [data-size="hero"]')).toBeNull();
        expect(screen.getByText(TITLE)).toBeTruthy();
        expect(screen.getAllByRole('button')).toHaveLength(1);
    });
});
