import { uploadSizeError } from '@/lib/upload';

/** A bill file chosen on the list, handed to the form it opens (a File cannot travel in a route) */
let file: File | null = null;

export const setPendingUpload = (f: File | null) => (file = f);

export function takePendingUpload(): File | null {
  const taken = file;
  file = null;
  return taken;
}

export const DOCUMENT_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';

/** Why a file cannot be used as the document of a bill, or null when it can */
export function documentFileError(f: File): string | null {
  if (!DOCUMENT_ACCEPT.split(',').includes(f.type)) return 'Choose a PDF, PNG, JPG or WebP file.';
  return uploadSizeError(f);
}

/** Opens the file chooser for the document of a bill */
export function pickDocumentFile(use: (f: File) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = DOCUMENT_ACCEPT;
  input.onchange = () => input.files?.[0] && use(input.files[0]);
  input.click();
}
