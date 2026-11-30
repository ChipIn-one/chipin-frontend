import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { SegmentedControl } from './SegmentedControl';

import styles from './SegmentedControl.module.css';

const items = [
    { value: 'a', label: 'First' },
    { value: 'b', label: 'Second' },
];

const rootOf = (name: string) => {
    const root = screen.getByRole('radio', { name }).closest('.rt-SegmentedControlRoot');
    if (!(root instanceof HTMLElement)) {
        throw new Error('SegmentedControl root not found');
    }
    return root;
};

const renderRoot = (size?: '1' | '2' | '3') => {
    render(<SegmentedControl items={items} defaultValue="a" size={size} />, { wrapper: Theme });

    const root = screen.getByRole('radio', { name: 'First' }).closest('.rt-SegmentedControlRoot');
    if (!(root instanceof HTMLElement)) {
        throw new Error('SegmentedControl root not found');
    }
    return root;
};

test('#1009 defaults to the 40 size 3 on every breakpoint with the DS look', () => {
    const root = renderRoot();

    expect(root.classList).toContain('rt-r-size-3');
    expect(root.classList).toContain(styles.root);
    expect([...root.classList].some(name => name.startsWith('sm:'))).toBe(false);
});

test('#1009 marks the selected segment and moves the selection with the arrow keys', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
        <SegmentedControl
            aria-label="Who paid"
            items={[...items, { value: 'c', label: 'Third' }]}
            defaultValue="a"
            onValueChange={onValueChange}
        />,
        { wrapper: Theme },
    );

    const first = screen.getByRole('radio', { name: 'First' });
    expect(first.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Second' }).getAttribute('aria-checked')).toBe(
        'false',
    );

    await user.click(first);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Second' }));
    await user.keyboard('{Enter}');

    expect(onValueChange).toHaveBeenLastCalledWith('b');
    expect(screen.getByRole('radio', { name: 'Second' }).getAttribute('aria-checked')).toBe('true');
});

test('#1009 disabled disables every segment and marks the root', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
        <SegmentedControl items={items} defaultValue="a" disabled onValueChange={onValueChange} />,
        { wrapper: Theme },
    );

    await user.click(screen.getByRole('radio', { name: 'Second' }));

    expect(onValueChange).not.toHaveBeenCalled();
    expect(rootOf('First').hasAttribute('data-disabled')).toBe(true);
    expect(screen.getByRole('radio', { name: 'Second' })).toHaveProperty('disabled', true);
});

test.each(['1', '2', '3'] as const)('passes an explicit size %s to the root', size => {
    const root = renderRoot(size);

    expect(root.classList).toContain(`rt-r-size-${size}`);
    expect([...root.classList].some(name => name.startsWith('sm:'))).toBe(false);
});

test('#969: fill adds the fill class and keeps the caller className', () => {
    render(<SegmentedControl items={items} defaultValue="a" fill className="caller" />, {
        wrapper: Theme,
    });

    const root = rootOf('First');
    expect(root.classList).toContain(styles.fill);
    expect(root.classList).toContain('caller');
});

test('#969: without fill the root has no fill class and keeps the caller className', () => {
    render(<SegmentedControl items={items} defaultValue="a" className="caller" />, {
        wrapper: Theme,
    });

    const root = rootOf('First');
    expect(styles.fill).toBeTruthy();
    expect(root.classList).not.toContain(styles.fill);
    expect(root.classList).toContain('caller');
});
