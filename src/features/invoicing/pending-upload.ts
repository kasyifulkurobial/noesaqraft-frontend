/** A bill file chosen on the list, handed to the form it opens (a File cannot travel in a route) */
let file: File | null = null;

export const setPendingUpload = (f: File | null) => (file = f);

export function takePendingUpload(): File | null {
  const taken = file;
  file = null;
  return taken;
}

export const DOCUMENT_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
/** The API takes 8 MB of JSON, and base64 makes a file a third larger */
const MAX_BYTES = 5 * 1024 * 1024;

/** Why a file cannot be used as the document of a bill, or null when it can */
export function documentFileError(f: File): string | null {
  if (!DOCUMENT_ACCEPT.split(',').includes(f.type)) return 'Choose a PDF, PNG, JPG or WebP file.';
  if (f.size > MAX_BYTES) return 'The file is larger than 5 MB.';
  return null;
}
