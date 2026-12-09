import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { SupportingPaneLayout } from './SupportingPaneLayout';
import layoutCss from './SupportingPaneLayout.module.css?raw';

const TITLE = 'Home';
const PANE_TEXT = 'Pane content';

test('DSH-029 renders the content pane and the named supporting pane after it', () => {
    render(
        <SupportingPaneLayout pane={<p>{PANE_TEXT}</p>} paneLabel="Balance and groups">
            <h1>{TITLE}</h1>
        </SupportingPaneLayout>,
    );

    const pane = screen.getByRole('complementary', { name: 'Balance and groups' });
    const title = screen.getByRole('heading', { name: 'Home' });

    expect(pane.textContent).toBe('Pane content');
    // Tab and reading order: the content, then the pane.
    expect(title.compareDocumentPosition(pane) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('DSH-029 without pane content there is no empty supporting pane', () => {
    render(
        <SupportingPaneLayout pane={null} paneLabel="Balance and groups">
            <h1>{TITLE}</h1>
        </SupportingPaneLayout>,
    );

    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Home' })).toBeTruthy();
});

test('DSH-029 the grid takes its widths from the layout tokens: content 560-640, gap 32, pane 360', () => {
    const css = layoutCss.replace(/\s+/g, ' ');

    expect(css).toContain('flex: 1 1 var(--cp-width-content)');
    expect(css).toContain('max-width: calc(var(--cp-width-content) + 2 * var(--cp-space-7))');
    expect(css).toContain('gap: var(--cp-space-6)');
    expect(css).toContain('width: var(--cp-width-narrow)');
    expect(css).toContain('position: sticky');
    // Pinned where it rests, 48 from the top level with the content pane's title row: the page
    // padding (space-6 = 32) plus the shell's (space-4 = 16), less the focus-ring margin.
    expect(css).toContain(
        '--_pane-top: calc( env(safe-area-inset-top) + var(--cp-space-6) + var(--cp-space-4) - var(--cp-space-1) )',
    );
    expect(css).not.toContain('--cp-bar-height');
    expect(css).toContain('top: var(--_pane-top)');
    expect(css).toContain('overflow-y: auto');
    expect(css).not.toMatch(/\d+px/);
});
