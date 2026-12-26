import { useRouter } from 'vue-router';
import type { InvoiceDocumentType } from '@nusa-erp/core-manifest';
import { useWorkspaceStore } from '@/stores/workspace';
import { DOCUMENT_META, documentTitle } from '../invoicing.meta';

/** Opens invoicing records inside the active workspace tab (drill, breadcrumb). */
export function useInvoicingNavigation() {
  const router = useRouter();
  const workspace = useWorkspaceStore();

  function open(path: string, title: string, icon: string, viewId: string, recordId?: string) {
    workspace.openTab({ moduleId: 'invoicing', viewId, recordId, title, icon, path, closable: true });
    router.push(path);
  }

  return {
    open,
    openInvoice: (inv: { id: string; documentNumber: string | null; documentType: InvoiceDocumentType; isReceipt?: boolean }) =>
      open(`/invoicing/invoices/${inv.id}`, documentTitle(inv), DOCUMENT_META[inv.documentType].icon, 'invoice', inv.id),
    openJournalItems: (inv: { id: string; documentNumber: string | null; documentType: InvoiceDocumentType; isReceipt?: boolean }) =>
      open(`/invoicing/invoices/${inv.id}/journal-items`, `Journal items ${documentTitle(inv)}`, 'mdi-book-open-page-variant-outline', 'invoice-journal-items', inv.id),
    editInvoice: (inv: { id: string; documentNumber: string | null }) =>
      open(`/invoicing/invoices/${inv.id}/edit`, `Edit ${inv.documentNumber ?? 'draft'}`, 'mdi-pencil-outline', 'invoice-edit', inv.id),
    newInvoice: (type: InvoiceDocumentType, partnerId?: string) =>
      open(
        `/invoicing/invoices/new?type=${type}${partnerId ? `&partnerId=${partnerId}` : ''}`,
        `New ${type === 'CUSTOMER_INVOICE' ? 'invoice' : DOCUMENT_META[type].label.toLowerCase()}`,
        'mdi-plus-box-outline',
        `invoice-new-${type}`,
      ),
    openPayment: (p: { id: string; paymentNumber: string }) => open(`/invoicing/payments/${p.id}`, p.paymentNumber, 'mdi-cash-multiple', 'payment', p.id),
    openBatch: (b: { id: string; name: string }) => open(`/invoicing/batch-payments/${b.id}`, b.name, 'mdi-bank-transfer-out', 'batch-payment', b.id),
  };
}
