import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { IMAGE_FILE_ACCEPT } from 'helpers/imageFile';
import { i18n } from 'i18n';

import { PhotoField } from './PhotoField';

const t = (key: string, options?: Record<string, unknown>) =>
    i18n.t(`common:${key}`, { ...options });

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
    // A rejected pick drops the earlier one (null), so it can never be saved.
    expect(onFileSelect.mock.calls).toEqual([[valid], [null], [null]]);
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

// A parent that keeps the pick, as the group cover draft does: a valid file becomes the preview,
// `null` drops it.
const PickingParent = ({ onPick }: { onPick: (file: File | null) => void }) => {
    const [preview, setPreview] = useState<string | null>(null);

    return (
        <PhotoField
            label="Group cover"
            previewUrl={preview}
            previewAlt="Cover"
            onFileSelect={file => {
                onPick(file);
                setPreview(file ? `blob:${file.name}` : null);
            }}
            onRemove={() => setPreview(null)}
        />
    );
};

test('#1009 valid pick, then invalid pick: the error shows and the valid pick is dropped', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onPick = vi.fn();
    const valid = image('cover.png', 'image/png');
    const { container } = render(<PickingParent onPick={onPick} />);

    await user.upload(fileInput(container), valid);
    expect(screen.getByAltText('Cover')).toBeTruthy();

    await user.upload(fileInput(container), image('cover.gif', 'image/gif'));
    expect(onPick.mock.calls).toEqual([[valid], [null]]);
    // The pick is dropped (the empty box again) and the error stays with it.
    expect(screen.queryByAltText('Cover')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(
        t('field.photo.errors.unsupportedType', { size: 5 }),
    );

    // A new valid pick clears the error.
    await user.upload(fileInput(container), valid);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByAltText('Cover')).toBeTruthy();
});

test('#1009 Remove clears the file error', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onRemove = vi.fn();
    const { container } = render(
        <PhotoField
            label="Group cover"
            previewUrl="blob:cover"
            previewAlt="Cover"
            onFileSelect={vi.fn()}
            onRemove={onRemove}
        />,
    );

    await user.upload(fileInput(container), image('cover.gif', 'image/gif'));
    expect(screen.getByRole('alert')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t('field.photo.remove') }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
});

test('#1009 an upload error: Try again re-runs the upload, not the picker', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { container } = render(
        <PhotoField
            label="Group cover"
            previewUrl="blob:cover"
            previewAlt="Cover"
            error="Upload failed"
            onRetry={onRetry}
            onFileSelect={vi.fn()}
        />,
    );
    const onPickerClick = vi.fn();
    fileInput(container).addEventListener('click', onPickerClick);

    await user.click(screen.getByRole('button', { name: t('field.photo.retry') }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onPickerClick).not.toHaveBeenCalled();
});

const OFFLINE_REASON = 'Offline';

test('NET-006 unavailable: focusable, named and described by the reason; it does nothing', async () => {
    const user = userEvent.setup();
    const onFileSelect = vi.fn();
    const { container } = render(
        <>
            <PhotoField
                label="Group cover"
                previewAlt="Cover"
                unavailableReasonId="reason"
                onFileSelect={onFileSelect}
            />
            <p id="reason">{OFFLINE_REASON}</p>
        </>,
    );
    const input = fileInput(container);

    expect(input.disabled).toBe(false);
    expect(input.getAttribute('aria-disabled')).toBe('true');
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain('reason');
    await user.tab();
    expect(document.activeElement).toBe(input);
    // Activating it opens no file dialog.
    expect(fireEvent.click(input)).toBe(false);
    await user.upload(input, image('cover.png', 'image/png'));
    expect(onFileSelect).not.toHaveBeenCalled();
});

test('GRP-019 empty with art: the art fills the box under the picker, which keeps its name and hint', async () => {
    const user = userEvent.setup();
    const onFileSelect = vi.fn();
    const { container, rerender } = render(
        <PhotoField
            label="Group cover"
            previewAlt="Cover"
            emptyArt={<span data-testid="cover-art" />}
            onFileSelect={onFileSelect}
        />,
    );

    const input = fileInput(container);
    const art = screen.getByTestId('cover-art');
    expect(screen.getByLabelText(`Group cover ${t('field.photo.add')}`)).toBe(input);
    expect(input.getAttribute('aria-describedby')).toBe(
        screen.getByText('JPEG, PNG or WebP up to 5 MB').id,
    );
    // Decorative, inside the picker's box.
    expect(art.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(art.closest('label')).toBe(input.closest('label'));

    const valid = image('cover.png', 'image/png');
    await user.upload(input, valid);
    expect(onFileSelect).toHaveBeenCalledWith(valid);

    // A preview wins over the art.
    rerender(
        <PhotoField
            label="Group cover"
            previewUrl="blob:cover"
            previewAlt="Cover"
            emptyArt={<span data-testid="cover-art" />}
            onFileSelect={onFileSelect}
        />,
    );
    expect(screen.queryByTestId('cover-art')).toBeNull();
    expect(screen.getByAltText('Cover')).toBeTruthy();
});

test('GRP-019 the art description joins the picker description only while the art shows', () => {
    const { container, rerender } = render(
        <>
            <PhotoField
                label="Group cover"
                previewAlt="Cover"
                emptyArt={<span data-testid="cover-art" />}
                emptyArtDescriptionId="cover-caption"
                onFileSelect={vi.fn()}
            />
            <p id="cover-caption" />
        </>,
    );
    const hintId = screen.getByText('JPEG, PNG or WebP up to 5 MB').id;

    expect(fileInput(container).getAttribute('aria-describedby')).toBe(`${hintId} cover-caption`);

    // Without art the field is as before: the hint only.
    rerender(
        <PhotoField
            label="Group cover"
            previewAlt="Cover"
            emptyArtDescriptionId="cover-caption"
            onFileSelect={vi.fn()}
        />,
    );
    expect(fileInput(container).getAttribute('aria-describedby')).toBe(
        screen.getByText('JPEG, PNG or WebP up to 5 MB').id,
    );
});
