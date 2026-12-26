import { onBeforeUnmount, ref } from 'vue';
import { collaborationApi } from '@/features/collaboration/api';
import { invoicingApi } from '../api/invoicing.service';
import { DOCUMENT_ACCEPT } from '../pending-upload';

export interface BillDocumentView {
  url: string;
  name: string;
  isPdf: boolean;
}

/** How the chatter files the attachments of each side */
const chatterType = (customer: boolean) => (customer ? 'INVOICE' : 'VENDOR_BILL');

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

async function newestAttachment(id: string, customer: boolean): Promise<{ blob: Blob; name: string } | null> {
  const files = (await collaborationApi.getFeed(chatterType(customer), id)).attachments.filter((a) => DOCUMENT_ACCEPT.split(',').includes(a.mimeType));
  const newest = files.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!newest) return null;
  const { fileData } = await collaborationApi.getAttachment(newest.id);
  return { blob: toBlob(fileData, newest.mimeType), name: newest.fileName };
}

async function printed(id: string): Promise<{ blob: Blob; name: string } | null> {
  const res = await fetch(invoicingApi.invoicePdfUrl(id), { credentials: 'include' });
  return res.ok ? { blob: await res.blob(), name: 'Preview' } : null;
}

/**
 * The vendor's file is kept with the attachments of the bill; a bill without one is shown as it prints.
 * Our own document (`isCustomer`) is always shown as the customer gets it.
 */
export function useBillDocument(isCustomer: () => boolean = () => false) {
  const view = ref<BillDocumentView | null>(null);
  const loading = ref(false);
  let wanted = '';

  function clear() {
    if (view.value) URL.revokeObjectURL(view.value.url);
    view.value = null;
  }

  // Only the types of DOCUMENT_ACCEPT are ever shown: a blob URL runs in this origin, so HTML or SVG must not get here
  function show(blob: Blob, name: string) {
    clear();
    if (DOCUMENT_ACCEPT.split(',').includes(blob.type)) view.value = { url: URL.createObjectURL(blob), name, isPdf: blob.type === 'application/pdf' };
  }

  /** The newest PDF or image attached to the document; `print`: without one, the document made from its data */
  async function load(id: string, print = false) {
    clear();
    wanted = id;
    loading.value = true;
    try {
      const attached = print && isCustomer() ? null : await newestAttachment(id, isCustomer()).catch(() => null);
      const doc = attached ?? (print ? await printed(id) : null);
      // Another document was opened meanwhile
      if (doc && wanted === id) show(doc.blob, doc.name);
    } catch {
      if (wanted === id) clear();
    } finally {
      if (wanted === id) loading.value = false;
    }
  }

  async function upload(id: string, file: File) {
    await collaborationApi.uploadAttachment({
      documentType: chatterType(isCustomer()),
      documentId: id,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      fileData: await readAsDataUrl(file),
    });
  }

  onBeforeUnmount(() => {
    wanted = '';
    clear();
  });
  return { view, loading, show, clear, load, upload };
}
