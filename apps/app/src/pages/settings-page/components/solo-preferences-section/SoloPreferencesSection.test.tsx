import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { SoloPreferencesSection } from './SoloPreferencesSection';

import 'i18n/index';

test('renders the two Solo preference switches in their own section', () => {
    render(<SoloPreferencesSection isLoading={false} />);

    expect(screen.getByRole('heading', { name: 'Solo Preferences' })).toBeTruthy();
    for (const name of ['Solo Mode by default', 'Save group expenses to Solo']) {
        const soloSwitch = screen.getByRole('switch', { name });

        // The Solo settings switch on in the Solo mode colour.
        expect(soloSwitch.nextElementSibling?.getAttribute('data-tone')).toBe('solo');
    }
});
