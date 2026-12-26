import { UPLOAD_MAX_BYTES } from '@nusa-erp/core-manifest';

export const UPLOAD_LIMIT = `${UPLOAD_MAX_BYTES / 1024 / 1024} MB`;

/** Why a file is too large to upload, or null when it is not. The server checks it again and stores the file compressed. */
export const uploadSizeError = (file: File): string | null => (file.size > UPLOAD_MAX_BYTES ? `The file can be at most ${UPLOAD_LIMIT}.` : null);
