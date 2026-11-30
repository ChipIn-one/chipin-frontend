import { useEffect, useRef, useState } from 'react';

interface GroupCoverDraft {
    coverPreviewUrl?: string;
    selectedCoverFile?: File;
    uploadProgress: number;
    /** A file that passed the `PhotoField` check (type and size, `helpers/imageFile`). */
    selectCoverFile: (file: File) => void;
    /** Drops the picked file: the form shows the saved cover again, or the empty field. */
    clearCoverFile: () => void;
    setUploadProgress: (progress: number) => void;
}

const useGroupCoverDraft = (isSaving: boolean): GroupCoverDraft => {
    const [selectedCoverFile, setSelectedCoverFile] = useState<File>();
    const [coverPreviewUrl, setCoverPreviewUrl] = useState<string>();
    const coverPreviewUrlRef = useRef<string | undefined>(undefined);
    const [uploadProgress, setUploadProgress] = useState(0);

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
    };

    const selectCoverFile = (file: File) => {
        if (!isSaving) {
            replacePreview(file);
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
        selectCoverFile,
        clearCoverFile,
        setUploadProgress,
    };
};

export { useGroupCoverDraft };
