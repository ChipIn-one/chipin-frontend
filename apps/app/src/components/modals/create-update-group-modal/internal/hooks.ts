import { useEffect, useRef, useState } from 'react';

interface GroupCoverDraft {
    coverPreviewUrl?: string;
    selectedCoverFile?: File;
    uploadProgress: number;
    /** The last cover upload failed: the field shows it with Try again (cleared by a new pick). */
    uploadError?: string;
    /**
     * A file that passed the `PhotoField` check (type and size, `helpers/imageFile`); `null` when a
     * pick failed it, which drops the earlier pick so Save never uploads it.
     */
    selectCoverFile: (file: File | null) => void;
    /** Drops the picked file: the form shows the saved cover again, or the empty field. */
    clearCoverFile: () => void;
    setUploadProgress: (progress: number) => void;
    setUploadError: (message: string | undefined) => void;
}

const useGroupCoverDraft = (isSaving: boolean): GroupCoverDraft => {
    const [selectedCoverFile, setSelectedCoverFile] = useState<File>();
    const [coverPreviewUrl, setCoverPreviewUrl] = useState<string>();
    const coverPreviewUrlRef = useRef<string | undefined>(undefined);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadError, setUploadError] = useState<string>();

    useEffect(() => {
        return () => {
            if (coverPreviewUrlRef.current) {
                URL.revokeObjectURL(coverPreviewUrlRef.current);
            }
        };
    }, []);

    const replacePreview = (file?: File) => {
        if (coverPreviewUrlRef.current) {
            URL.revokeObjectURL(coverPreviewUrlRef.current);
        }
        const nextPreviewUrl = file ? URL.createObjectURL(file) : undefined;

        coverPreviewUrlRef.current = nextPreviewUrl;
        setCoverPreviewUrl(nextPreviewUrl);
        setSelectedCoverFile(file);
        setUploadProgress(0);
        setUploadError(undefined);
    };

    const selectCoverFile = (file: File | null) => {
        if (!isSaving) {
            replacePreview(file ?? undefined);
        }
    };

    const clearCoverFile = () => {
        if (!isSaving) {
            replacePreview();
        }
    };

    return {
        coverPreviewUrl,
        selectedCoverFile,
        uploadProgress,
        uploadError,
        selectCoverFile,
        clearCoverFile,
        setUploadProgress,
        setUploadError,
    };
};

export { useGroupCoverDraft };
