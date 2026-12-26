import { onBeforeUnmount, ref } from 'vue';
import { collaborationApi } from '@/features/collaboration/api';
import { DOCUMENT_ACCEPT } from '../pending-upload';

const DOCUMENT_TYPE = 'VENDOR_BILL';

function toBlob(dataUrl: string, type: string): Blob {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The file could not be read'));
    reader.readAsDataURL(file);
  });

/** The scan or PDF of a vendor bill, kept with its attachments and shown beside it */
export function useBillDocument() {
  const view = ref<{ url: string; name: string; isPdf: boolean } | null>(null);

  function clear() {
    if (view.value) URL.revokeObjectURL(view.value.url);
    view.value = null;
  }

  // Only the types of DOCUMENT_ACCEPT are ever shown: a blob URL runs in this origin, so HTML or SVG must not get here
  function show(blob: Blob, name: string) {
    clear();
    if (DOCUMENT_ACCEPT.split(',').includes(blob.type)) view.value = { url: URL.createObjectURL(blob), name, isPdf: blob.type === 'application/pdf' };
  }

  /** The newest PDF or image attached to the document; without one, or without access to it, nothing is shown */
  async function load(id: string) {
    clear();
    try {
      const files = (await collaborationApi.getFeed(DOCUMENT_TYPE, id)).attachments.filter((a) => DOCUMENT_ACCEPT.split(',').includes(a.mimeType));
      const newest = files.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!newest) return;
      const { fileData } = await collaborationApi.getAttachment(newest.id);
      show(toBlob(fileData, newest.mimeType), newest.fileName);
    } catch {
      clear();
    }
  }

  async function upload(id: string, file: File) {
    await collaborationApi.uploadAttachment({
      documentType: DOCUMENT_TYPE,
      documentId: id,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      fileData: await readAsDataUrl(file),
    });
  }

  onBeforeUnmount(clear);
  return { view, show, clear, load, upload };
}
