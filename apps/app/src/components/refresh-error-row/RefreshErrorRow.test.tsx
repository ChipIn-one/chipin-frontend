import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { RefreshErrorRow } from './RefreshErrorRow';

import 'i18n/index';

test('#1015 an alert with the message and a Retry that reads again', async () => {
    const onRetry = vi.fn();
    render(<RefreshErrorRow onRetry={onRetry} />);

    expect(screen.getByRole('alert').textContent).toContain("We couldn't refresh this page.");
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
});

test('#1015 the texts are translated in Russian', async () => {
    await i18n.changeLanguage('ru');
    render(<RefreshErrorRow onRetry={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Повторить' })).toBeTruthy();
    await i18n.changeLanguage('en');
});
