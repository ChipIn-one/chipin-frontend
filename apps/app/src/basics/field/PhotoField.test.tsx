import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { IMAGE_FILE_ACCEPT } from 'helpers/imageFile';
import { i18n } from 'i18n';

import { PhotoField } from './PhotoField';

const t = (key: string, options?: Record<string, unknown>) => i18n.t(`common:${key}`, options);

const fileInput = (container: HTMLElement) => {
    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) {
        throw new Error('file input not found');
    }
    return input;
};

const image = (name: string, type: string, size = 1024) =>
    new File([new Uint8Array(size)], name, { type });

test('#1009 empty: the whole box is the picker, named by the label and "Add photo"', () => {
    const { container } = render(
        <PhotoField label="Group cover" previewAlt="Cover" onFileSelect={vi.fn()} />,
    );

    const input = fileInput(container);
    expect(input.getAttribute('accept')).toBe(IMAGE_FILE_ACCEPT);
    expect(screen.getByLabelText(`Group cover ${t('field.photo.add')}`)).toBe(input);
    // #1009: the limit comes from IMAGE_MAX_FILE_SIZE_BYTES, not the text.
    expect(screen.getByText('JPEG, PNG or WebP up to 5 MB')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
});

test('#1009 a valid file is passed on; a wrong type or a file over 5 MB shows the error', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onFileSelect = vi.fn();
    const { container } = render(
        <PhotoField label="Group cover" previewAlt="Cover" onFileSelect={onFileSelect} />,
    );

    const valid = image('cover.png', 'image/png');
    await user.upload(fileInput(container), valid);
    expect(onFileSelect).toHaveBeenCalledWith(valid);
    expect(screen.queryByRole('alert')).toBeNull();

    await user.upload(fileInput(container), image('cover.gif', 'image/gif'));
    expect(screen.getByRole('alert').textContent).toBe(
        t('field.photo.errors.unsupportedType', { size: 5 }),
    );
    expect(fileInput(container).getAttribute('aria-invalid')).toBe('true');

    await user.upload(fileInput(container), image('big.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert').textContent).toBe('Use JPEG, PNG or WebP up to 5 MB.');
    expect(onFileSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: t('field.photo.retry') })).toBeTruthy();
});

test('#1009 uploaded: the preview with Change and Remove', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    render(
        <PhotoField
            label="Group cover"
            previewUrl="https://example.test/cover.jpg"
            previewAlt="Group cover preview"
            onFileSelect={vi.fn()}
            onRemove={onRemove}
        />,
    );

    expect(screen.getByAltText('Group cover preview')).toBeTruthy();
    expect(screen.getByRole('button', { name: t('field.photo.change') })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t('field.photo.remove') }));
    expect(onRemove).toHaveBeenCalledTimes(1);
});

test('#1009 uploading: the progress with its percent and no actions', () => {
    render(
        <PhotoField
            label="Group cover"
            previewUrl="https://example.test/cover.jpg"
            previewAlt="Group cover preview"
            isUploading
            progress={64}
            onFileSelect={vi.fn()}
            onRemove={vi.fn()}
        />,
    );

    expect(screen.getByText(t('field.photo.progress', { progress: 64 }))).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: t('field.photo.progressLabel') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('field.photo.change') })).toBeNull();
});

test('#1009 error from the upload shows under the empty box with Try again', () => {
    render(
        <PhotoField
            label="Group cover"
            previewAlt="Cover"
            error="Upload failed"
            onFileSelect={vi.fn()}
        />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Upload failed');
    expect(screen.getByRole('button', { name: t('field.photo.retry') })).toBeTruthy();
});
