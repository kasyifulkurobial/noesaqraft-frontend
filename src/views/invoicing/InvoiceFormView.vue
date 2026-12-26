<script setup lang="ts">
import { useFiscalTaxes } from '@/features/taxes/useFiscalTaxes';
import { addDaysIso, todayIso } from '@/lib/date';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { computePaymentSchedule, type CashRoundingDto, type ContactDetailDto, type ContactInvoicingSummaryDto, type ContactListItemDto, type InvoiceDetailDto, type PaymentTermDto, type ProductListItemDto, type UomDto, type DocumentOtherInfo, type InvoiceDocumentType } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useTabBack } from '@/composables/useTabNavigation';
import { commercialApi } from '@/features/commercial/api';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { productsApiService } from '@/features/products/products.service';
import { useAnalyticAccounts } from '@/composables/useAnalyticAccounts';
import InvoiceLinesEditor, { type EditableInvoiceLine } from '@/features/invoicing/components/InvoiceLinesEditor.vue';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { DOCUMENT_META, isDiscountLine } from '@/features/invoicing/invoicing.meta';
import { useCompanyTaxes } from '@/features/taxes/useCompanyTaxes';
import BillAutoComplete from '@/features/invoicing/components/BillAutoComplete.vue';
import DocumentPreview from '@/features/invoicing/components/DocumentPreview.vue';
import DocumentOtherInfoFields from '@/features/invoicing/components/DocumentOtherInfoFields.vue';
import { useBillDocument } from '@/features/invoicing/composables/useBillDocument';
import { documentFileError, pickDocumentFile, setPendingUpload, takePendingUpload } from '@/features/invoicing/pending-upload';

const route = useRoute();
const router = useRouter();
const workspace = useWorkspaceStore();
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const tabBack = useTabBack();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const documentType = ref<InvoiceDocumentType>(String(route.query.type) in DOCUMENT_META ? (route.query.type as InvoiceDocumentType) : 'CUSTOMER_INVOICE');
const meta = computed(() => DOCUMENT_META[documentType.value]);
const isVendor = computed(() => meta.value.side === 'VENDOR');
const dateLabel = computed(() => ({ CUSTOMER_INVOICE: 'Invoice date', CUSTOMER_CREDIT_NOTE: 'Credit note date', VENDOR_BILL: 'Bill date', VENDOR_CREDIT_NOTE: 'Refund date' })[documentType.value]);

const existing = ref<InvoiceDetailDto | null>(null);
const partnerId = ref<string | null>(null);
const invoiceDate = ref(todayIso());
const dueDate = ref(addDaysIso(30));
const paymentTermId = ref<string | null>(null);
const paymentTerms = ref<PaymentTermDto[]>([]);
// A due date typed by the user wins over the one computed from the payment term
const dueManual = ref(false);
const vendorReference = ref('');
const other = ref<DocumentOtherInfo>({
  accountingDate: null,
  deliveryAddress: null,
  deliveryDate: null,
  paymentReference: '',
  partnerBankAccountId: null,
  preferredMethod: null,
  fiscalPositionId: null,
  incoterm: null,
  incotermLocation: '',
  autoPost: 'no',
  autoPostUntil: null,
  isReceipt: false,
  reviewed: false,
  journalId: typeof route.query.journalId === 'string' ? route.query.journalId : null,
});
const notes = ref('');
const lines = ref<EditableInvoiceLine[]>([
  {
    key: 1,
    lineKind: 'PRODUCT',
    productId: null,
    productName: null,
    description: '',
    quantity: 1,
    uomId: null,
    unitPrice: null,
    discountPercent: 0,
    taxCodeId: null,
    withholdingTaxCodeId: null,
    analyticDistribution: null,
    deductiblePercent: 100,
  },
]);
const companyTaxes = useCompanyTaxes();
const analytic = useAnalyticAccounts();

const partners = ref<ContactListItemDto[]>([]);
const products = ref<ProductListItemDto[]>([]);
const uoms = ref<UomDto[]>([]);
const cashRoundings = ref<CashRoundingDto[]>([]);
const cashRoundingId = ref<string | null>(null);

const loading = ref(true);
const saving = ref(false);
const error = ref<string | null>(null);
const fieldErrors = ref<{ partner?: string }>({});
const lineErrors = ref<Record<number, string>>({});
const tab = ref<'lines' | 'other'>('lines');
const isDirty = ref(false);
const discardOpen = ref(false);
let pendingTarget: string | null = null;

const isLinked = computed(() => Boolean(existing.value && (existing.value.salesOrderId || existing.value.purchaseOrderId || existing.value.reversedInvoice || existing.value.isDownPayment)));

useRecordTitle(() => isEdit.value && existing.value?.documentNumber ? `Edit ${existing.value.documentNumber}` : undefined);

onMounted(async () => {
  try {
    if (isEdit.value) {
      const inv = await invoicingApi.getInvoice(id.value!);
      existing.value = inv;
      documentType.value = inv.documentType;
      partnerId.value = inv.partnerId;
      invoiceDate.value = inv.invoiceDate.slice(0, 10);
      dueDate.value = inv.dueDate?.slice(0, 10) ?? '';
      paymentTermId.value = inv.paymentTerm?.id ?? null;
      dueManual.value = true;
      vendorReference.value = inv.vendorReference ?? '';
      other.value = {
        accountingDate: inv.accountingDate?.slice(0, 10) ?? null,
        deliveryAddress: inv.deliveryAddress,
        deliveryDate: inv.deliveryDate?.slice(0, 10) ?? null,
        paymentReference: inv.paymentReference ?? '',
        partnerBankAccountId: inv.partnerBankAccountId,
        preferredMethod: inv.preferredMethod,
        fiscalPositionId: inv.fiscalPositionId,
        incoterm: inv.incoterm,
        incotermLocation: inv.incotermLocation ?? '',
        autoPost: inv.autoPost,
        autoPostUntil: inv.autoPostUntil?.slice(0, 10) ?? null,
        isReceipt: inv.isReceipt,
        reviewed: inv.reviewed,
        journalId: inv.journalId,
        salespersonId: inv.salespersonId,
      };
      void original.load(inv.id);
      void loadPartner(inv.partnerId);
      notes.value = inv.notes ?? '';
      cashRoundingId.value = inv.cashRoundingId;
      lines.value = inv.lines.map((l, i) => ({
        key: i + 1,
        lineKind: l.lineKind,
        productId: l.productId,
        productName: l.productSkuSnapshot ? `[${l.productSkuSnapshot}] ${l.productNameSnapshot}` : l.productNameSnapshot,
        description: l.description ?? '',
        quantity: Number(l.quantity),
        loadedQuantity: Number(l.quantity),
        uomId: l.uomId,
        unitPrice: Number(l.unitPrice),
        discountPercent: Number(l.discountPercent),
        taxCodeId: l.taxCodeId,
        withholdingTaxCodeId: l.withholdingTaxCodeId ?? null,
        analyticDistribution: l.analyticDistribution ?? null,
        deferredStartDate: l.deferredStartDate?.slice(0, 10) ?? null,
        deferredEndDate: l.deferredEndDate?.slice(0, 10) ?? null,
        deductiblePercent: Number(l.deductiblePercent),
      }));
      if (inv.status !== 'DRAFT') error.value = 'Only draft documents can be edited. Use a credit note for corrections.';
    }
    const [, , c, p, u, terms, roundings, users] = await Promise.all([
      companyTaxes.load(isVendor.value ? 'PURCHASE' : 'SALE'),
      analytic.load(),
      contactsApiService.getContacts({ isActive: true, limit: 100, ...(isVendor.value ? { isVendor: true } : { isCustomer: true }) }),
      productsApiService.getProducts({ isActive: true, limit: 100 }),
      productsApiService.getUoms(),
      paymentTermsApi.list().catch(() => [] as PaymentTermDto[]),
      invoicingApi.getCashRoundings().catch(() => [] as CashRoundingDto[]),
      isVendor.value ? [] : commercialApi.getCompanyUsers().catch(() => []),
    ]);
    salespeople.value = users.map((x) => ({ value: x.id, title: x.fullName }));
    if (!isEdit.value) proposeSalesperson();
    cashRoundings.value = roundings;
    paymentTerms.value = terms;
    partners.value = c.data;
    products.value = p.data;
    uoms.value = u;
    if (!isEdit.value && typeof route.query.partnerId === 'string') pickPartner(route.query.partnerId);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The form data could not be loaded';
  } finally {
    loading.value = false;
    setTimeout(() => (isDirty.value = Boolean(newFile.value)));
  }
});

watch([partnerId, invoiceDate, dueDate, paymentTermId, vendorReference, other, notes, lines, cashRoundingId], () => (isDirty.value = true), { deep: true });

const paymentTermOptions = computed(() => {
  const options = paymentTerms.value.map((t) => ({ value: t.id, title: t.name }));
  const stored = existing.value?.paymentTerm;
  if (stored && !options.some((o) => o.value === stored.id)) options.unshift({ value: stored.id, title: stored.name });
  return options;
});

function documentTotal(): number {
  return Number(
    companyTaxes.previewTotals(lines.value.map((l) => ({ quantity: l.quantity ?? 0, unitPrice: l.unitPrice ?? 0, discountPercent: l.discountPercent ?? 0, taxCodeId: l.taxCodeId, withholdingTaxCodeId: l.withholdingTaxCodeId }))).totalAmount ?? 0,
  );
}

/** Due date = the last installment date of the selected term, until the user types a due date. */
function applyTermDueDate() {
  if (dueManual.value || !paymentTermId.value || !invoiceDate.value) return;
  const term = paymentTerms.value.find((t) => t.id === paymentTermId.value);
  if (!term) return;
  const schedule = computePaymentSchedule(term, documentTotal() || 1, invoiceDate.value);
  const last = schedule[schedule.length - 1]?.dueDate;
  if (last) dueDate.value = last;
}
watch([paymentTermId, invoiceDate, lines], applyTermDueDate, { deep: true });
function onPaymentTermChange() {
  dueManual.value = false;
  applyTermDueDate();
}

// A down payment invoice cannot be rounded (the deduction must match it exactly)
const showCashRounding = computed(() => !existing.value?.isDownPayment);
const selectedRounding = computed(() => cashRoundings.value.find((r) => r.id === cashRoundingId.value) ?? null);

// "Always (upon invoice)" lowers the PPN as soon as the term is chosen; the server does the same
const taxDiscountPercent = computed(() => {
  if (documentType.value.endsWith('CREDIT_NOTE')) return Number(existing.value?.taxDiscountPercent ?? 0);
  if (existing.value?.isDownPayment) return 0;
  const term = paymentTerms.value.find((t) => t.id === paymentTermId.value);
  return term?.earlyDiscount && term.discountComputation === 'mixed' ? Number(term.discountPercent) : 0;
});

const partnerCreditSummary = ref<ContactInvoicingSummaryDto | null>(null);
watch(
  [partnerId, isVendor],
  async ([pid, vendor]) => {
    partnerCreditSummary.value = null;
    if (!pid || vendor) return;
    try {
      partnerCreditSummary.value = await invoicingApi.getContactSummary(pid);
    } catch {
      partnerCreditSummary.value = null;
    }
  },
  { immediate: true },
);

const formatIdr = (amount: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);

const creditLimitWarning = computed(() => {
  if (documentType.value !== 'CUSTOMER_INVOICE') return null;
  const s = partnerCreditSummary.value;
  if (!s) return null;
  const limit = Number(s.creditLimit ?? 0);
  if (!Number.isFinite(limit) || limit <= 0) return null;
  const due = Number(s.receivableDue ?? 0);
  const currentTotal = Number(companyTaxes.previewTotals(lines.value.map((l) => ({ quantity: l.quantity ?? 0, unitPrice: l.unitPrice ?? 0, discountPercent: l.discountPercent ?? 0, taxCodeId: l.taxCodeId, withholdingTaxCodeId: l.withholdingTaxCodeId }))).totalAmount ?? 0);
  const projected = due + currentTotal;
  if (projected <= limit) return null;
  return { limit, due, currentTotal, projected };
});

const partnerOptions = computed(() => {
  const options = partners.value.map((c) => ({ value: c.id, title: c.name }));
  // Keep the stored partner selectable even if it falls outside the first page of contacts
  if (existing.value && !options.some((o) => o.value === existing.value!.partnerId)) {
    options.unshift({ value: existing.value.partnerId, title: existing.value.partnerName });
  }
  return options;
});
const productOptions = computed(() => {
  const options = products.value.map((p) => ({ value: p.id, title: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name }));
  // A line keeps its product, also when that is outside the first page of products
  const known = new Set(options.map((o) => o.value));
  for (const l of lines.value) if (l.productId && l.productName && !known.has(l.productId)) options.push({ value: l.productId, title: l.productName });
  return options;
});
const onStock = (productId: string | null) => {
  const p = products.value.find((x) => x.id === productId);
  return Boolean(p && (p.productType === 'GOODS' || p.landedCostOk));
};
function uomOptionsFor(productId: string | null) {
  const product = products.value.find((p) => p.id === productId);
  const base = uoms.value.find((u) => u.id === product?.baseUomId);
  return uoms.value.filter((u) => u.isActive && (!base || u.categoryId === base.categoryId)).map((u) => ({ value: u.id, title: `${u.name} (${u.symbol})` }));
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
function onSearchProducts(term: string) {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const res = await productsApiService.getProducts({ isActive: true, limit: 100, search: term || undefined });
    const known = new Map(products.value.map((p) => [p.id, p]));
    res.data.forEach((p) => known.set(p.id, p));
    products.value = Array.from(known.values());
  }, 300);
}

/** A product's default tax, when this document may use it (active code of the right scope, PKP company). */
function defaultTax(id: string | null): string | null {
  return id && companyTaxes.codes.value.some((c) => c.id === id && c.isActive) ? id : null;
}

const { fiscal, mapTax, remapLines } = useFiscalTaxes(partnerId, computed(() => other.value.fiscalPositionId ?? null));
function pickPartner(id: string | null) {
  partnerId.value = id;
  if (isVendor.value) other.value.partnerBankAccountId = null;
  void loadPartner(id, true);
  remapTaxes();
}
function remapTaxes() {
  const id = partnerId.value;
  void remapLines(id, lines, isVendor.value ? 'purchase' : 'sale', (taxId) => defaultTax(taxId) !== null);
}

// The salesperson of the customer, otherwise whoever makes the invoice, until one is chosen by hand
const salespeople = ref<Array<{ value: string; title: string }>>([]);
let proposedSalesperson: string | undefined;
function proposeSalesperson(ofContact?: string | null) {
  if (isVendor.value || other.value.salespersonId !== proposedSalesperson) return;
  proposedSalesperson = [ofContact, auth.user?.id].find((x) => salespeople.value.some((s) => s.value === x)) ?? undefined;
  other.value.salespersonId = proposedSalesperson;
}
const salespersonOptions = computed(() => {
  const stored = existing.value;
  if (!stored?.salespersonId || salespeople.value.some((s) => s.value === stored.salespersonId)) return salespeople.value;
  return [{ value: stored.salespersonId, title: stored.salespersonName ?? 'Former user' }, ...salespeople.value];
});

// The partner's bank accounts, warning, and what their documents start with. Accounts need contacts.financial; without it the list stays empty
const partnerContact = ref<ContactDetailDto | null>(null);
const partnerWarning = computed(() => (isVendor.value ? partnerContact.value?.purchaseWarning : partnerContact.value?.saleWarning) || null);
async function loadPartner(id: string | null, applyDefaults = false) {
  partnerContact.value = null;
  if (!id) return;
  const contact = await contactsApiService.getContactById(id).catch(() => null);
  if (!contact || partnerId.value !== id) return;
  partnerContact.value = contact;
  if (!applyDefaults) return;
  if (isVendor.value) {
    other.value.preferredMethod = contact.vendorPaymentMethod ?? null;
    other.value.partnerBankAccountId = (contact.bankAccounts?.find((b) => b.isPrimary) ?? contact.bankAccounts?.[0])?.id ?? null;
  } else {
    const to = contact.addresses.find((a) => a.type === 'DELIVERY');
    other.value.deliveryAddress = to ? [to.street, to.street2, to.city, to.province, to.postalCode].filter(Boolean).join(', ') : null;
    proposeSalesperson(contact.salespersonId);
  }
  const termId = isVendor.value ? contact.vendorPaymentTermId : contact.customerPaymentTermId;
  if (termId && !documentType.value.endsWith('CREDIT_NOTE')) {
    paymentTermId.value = termId;
    onPaymentTermChange();
  }
}
const bankAccounts = computed(() => {
  const options = (partnerContact.value?.bankAccounts ?? []).flatMap((b) => (b.id ? [{ value: b.id, title: `${b.bankName} ${b.accountNumber} (${b.accountHolder})` }] : []));
  const stored = existing.value;
  if (stored?.partnerBankAccountId && stored.partnerId === partnerId.value && !options.some((o) => o.value === stored.partnerBankAccountId)) {
    options.unshift({ value: stored.partnerBankAccountId, title: stored.partnerBankAccountLabel ?? 'Saved account' });
  }
  return options;
});

// The server refuses the same vendor reference twice; saying so while it is typed saves entering the whole bill
const duplicate = ref<{ id: string; documentNumber: string | null; documentType: InvoiceDetailDto['documentType'] } | null>(null);
let duplicateTimer: ReturnType<typeof setTimeout> | undefined;
watch([partnerId, vendorReference], ([pid, reference]) => {
  clearTimeout(duplicateTimer);
  duplicate.value = null;
  const wanted = reference.trim().toLowerCase();
  if (!isVendor.value || !pid || !wanted) return;
  duplicateTimer = setTimeout(async () => {
    const found = await invoicingApi.getInvoices({ documentType: documentType.value, partnerId: pid, search: reference.trim(), limit: 20 }).catch(() => null);
    if (vendorReference.value !== reference || partnerId.value !== pid) return;
    duplicate.value = found?.items.find((d) => d.id !== id.value && d.status !== 'CANCELLED' && d.vendorReference?.trim().toLowerCase() === wanted) ?? null;
  }, 500);
});
onBeforeUnmount(() => clearTimeout(duplicateTimer));

/** Lines of an earlier document go below the ones already typed; its vendor counts only while none is chosen */
function copyFrom(source: InvoiceDetailDto) {
  if (!partnerId.value) pickPartner(source.partnerId);
  const typed = lines.value.filter((l) => l.productId || l.description.trim() || l.unitPrice);
  let key = Date.now();
  const copies = source.lines
    .filter((l) => l.lineKind === 'PRODUCT' && Number(l.unitPrice) >= 0)
    .map((l) => ({
      key: key++,
      lineKind: l.lineKind,
      productId: l.productId,
      productName: l.productSkuSnapshot ? `[${l.productSkuSnapshot}] ${l.productNameSnapshot}` : l.productNameSnapshot,
      description: l.description ?? (l.productId ? '' : l.productNameSnapshot),
      quantity: Number(l.quantity),
      uomId: l.uomId,
      unitPrice: Number(l.unitPrice),
      discountPercent: Number(l.discountPercent),
      taxCodeId: defaultTax(l.taxCodeId),
      withholdingTaxCodeId: companyTaxes.withholdingCodes.value.some((c) => c.id === l.withholdingTaxCodeId && c.isActive) ? l.withholdingTaxCodeId ?? null : null,
      analyticDistribution: l.analyticDistribution ?? null,
      deductiblePercent: Number(l.deductiblePercent),
    }));
  if (copies.length) lines.value = [...typed, ...copies];
}
/** The order has its own draft bill now: this empty form makes way for it */
function openOrderBill(bill: { id: string; documentNumber: string | null }) {
  isDirty.value = false;
  nav.editInvoice(bill);
}

// The PDF or photo the document is typed from: shown beside the form, stored with the document once that is saved
const original = useBillDocument(() => !isVendor.value);
const newFile = ref<File | null>(null);
function useFile(file: File | null | undefined) {
  if (!file) return;
  const problem = documentFileError(file);
  if (problem) return void (error.value = problem);
  newFile.value = file;
  original.show(file, file.name);
  isDirty.value = true;
}
if (!isEdit.value) useFile(takePendingUpload());
function removeFile() {
  newFile.value = null;
  if (id.value) void original.load(id.value);
  else original.clear();
}

function onProductSelected(productId: string, key: number) {
  const p = products.value.find((x) => x.id === productId);
  if (!p) return;
  const tax = defaultTax(isVendor.value ? p.purchaseTaxCodeId : p.saleTaxCodeId);
  lines.value = lines.value.map((l) =>
    l.key === key ? { ...l, uomId: p.baseUomId, unitPrice: Number(isVendor.value ? p.purchasePrice : p.salePrice), taxCodeId: tax ? mapTax(tax) : l.taxCodeId } : l,
  );
}

function validate(): boolean {
  fieldErrors.value = {};
  lineErrors.value = {};
  if (!partnerId.value) fieldErrors.value.partner = isVendor.value ? 'Select a vendor' : 'Select a customer';
  for (const l of lines.value) {
    if (l.lineKind === 'DOWN_PAYMENT_DEDUCTION') continue;
    if (isDiscountLine(l)) {
      if (!l.quantity || l.quantity <= 0) lineErrors.value[l.key] = 'Quantity must be greater than 0';
      continue;
    }
    if (!isLinked.value && !l.productId && !l.description.trim()) lineErrors.value[l.key] = 'Select a product or enter a description';
    else if (!l.quantity || l.quantity <= 0) lineErrors.value[l.key] = 'Quantity must be greater than 0';
    else if (l.unitPrice === null || l.unitPrice < 0) lineErrors.value[l.key] = 'Unit price cannot be empty or negative';
  }
  if (Object.keys(lineErrors.value).length) {
    error.value = 'Check the highlighted document lines.';
    tab.value = 'lines';
  }
  return Object.keys(fieldErrors.value).length === 0 && Object.keys(lineErrors.value).length === 0;
}

async function save() {
  error.value = null;
  if (!validate()) return;
  saving.value = true;
  const payloadLines = lines.value.map((l) =>
    l.lineKind === 'DOWN_PAYMENT_DEDUCTION'
      ? { quantity: 1, unitPrice: 0, ...(l.reverseDownPayment === undefined ? {} : { reverseDownPayment: l.reverseDownPayment }) } // server keeps deduction amounts
      : {
          productId: l.productId,
          description: l.description.trim() || null,
          quantity: l.quantity!,
          uomId: l.uomId,
          unitPrice: isDiscountLine(l) ? 0 : l.unitPrice!, // the server keeps the price of a discount line
          discountPercent: l.discountPercent ?? 0,
          taxCodeId: l.taxCodeId,
          withholdingTaxCodeId: l.withholdingTaxCodeId,
          analyticDistribution: l.analyticDistribution ?? null,
          ...(isDiscountLine(l) || (isVendor.value && onStock(l.productId)) ? {} : { deferredStartDate: l.deferredStartDate ?? null, deferredEndDate: l.deferredEndDate ?? null }),
          ...(isVendor.value && !isDiscountLine(l) && !onStock(l.productId) ? { deductiblePercent: l.deductiblePercent ?? 100 } : {}),
        },
  );
  const iso = (day: string | null | undefined) => (day ? new Date(day).toISOString() : null);
  const header = {
    ...other.value,
    accountingDate: iso(other.value.accountingDate),
    deliveryDate: iso(other.value.deliveryDate),
    autoPostUntil: iso(other.value.autoPostUntil),
    paymentReference: other.value.paymentReference?.trim() || null,
    incotermLocation: other.value.incotermLocation?.trim() || null,
    invoiceDate: new Date(invoiceDate.value).toISOString(),
    paymentTermId: paymentTermId.value,
    dueDate: dueDate.value ? new Date(dueDate.value).toISOString() : null,
    vendorReference: vendorReference.value.trim() || null,
    notes: notes.value.trim() || null,
    cashRoundingId: cashRoundingId.value,
  };
  try {
    const saved = isEdit.value
      ? await invoicingApi.updateInvoice(id.value!, { version: existing.value!.version, ...(isLinked.value ? {} : { partnerId: partnerId.value! }), ...header, lines: payloadLines })
      : await invoicingApi.createInvoice({ documentType: documentType.value, partnerId: partnerId.value!, ...header, lines: payloadLines });
    isDirty.value = false;
    if (newFile.value) {
      const file = newFile.value;
      // The bill is saved either way: its page offers to attach the file again
      await original.upload(saved.id, file).catch(() => setPendingUpload(file));
    }
    nav.openInvoice(saved);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The document could not be saved';
  } finally {
    saving.value = false;
  }
}

function cancel() {
  tabBack(() => {
    if (existing.value) nav.openInvoice(existing.value);
    else router.push(meta.value.listPath);
  });
}

const guardUnsaved = (to: RouteLocationNormalized) => {
  if (!isDirty.value) return true;
  pendingTarget = to.fullPath;
  discardOpen.value = true;
  return false;
};
onBeforeRouteLeave(guardUnsaved);
onBeforeRouteUpdate(guardUnsaved);

function confirmDiscard() {
  discardOpen.value = false;
  isDirty.value = false;
  const target = pendingTarget;
  pendingTarget = null;
  if (target) router.push(target);
}

function stayOnForm() {
  pendingTarget = null;
  const own = workspace.tabs.find((t) => t.path === route.fullPath);
  if (own) workspace.setActiveTab(own.id);
}
const headerActions = computed<RecordAction[]>(() => {
  return [
    { id: 'save', label: 'Save draft', icon: 'mdi-content-save-outline', primary: true, loading: saving.value, disabled: loading.value || (isEdit.value && existing.value?.status !== 'DRAFT'), onClick: save },
    { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: saving.value, onClick: cancel },
    { id: 'attach', label: 'Attach file', icon: 'mdi-paperclip', disabled: saving.value, onClick: () => pickDocumentFile(useFile) },
  ];
});
</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEdit ? `Edit ${existing?.documentNumber ?? `draft ${meta.label.toLowerCase()}`}` : `New ${meta.label.toLowerCase()}`"
      subtitle="Drafts have no journal impact. The document number is assigned when it is posted."
      :actions="headerActions"
    />

    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <template v-else>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
      <v-alert v-if="partnerWarning" type="warning" variant="tonal" density="compact" class="mb-4"><strong>{{ partnerContact?.name }}:</strong> {{ partnerWarning }}</v-alert>
      <v-alert v-if="creditLimitWarning" type="warning" variant="tonal" density="compact" class="mb-4">
        <strong>Credit limit warning:</strong> Customer credit limit is {{ formatIdr(creditLimitWarning.limit) }}. Current receivable due is {{ formatIdr(creditLimitWarning.due) }}; with this invoice ({{ formatIdr(creditLimitWarning.currentTotal) }}), total exposure will be {{ formatIdr(creditLimitWarning.projected) }}.
      </v-alert>
      <v-alert v-if="isLinked" type="info" variant="tonal" density="compact" class="mb-4">
        This document comes from {{ existing?.originDocumentNumber ?? 'another document' }}. Products, units and partner are fixed; quantity, price and discount can be adjusted. Quantity limits are checked again when posting.
      </v-alert>

      <v-alert v-if="duplicate" type="warning" variant="tonal" density="compact" class="mb-4">
        {{ duplicate.documentNumber ?? 'A draft' }} of this vendor already has this reference.
        <v-btn variant="text" class="link-btn" @click="nav.openInvoice(duplicate)">Open it</v-btn>
      </v-alert>

      <div class="layout" :class="{ split: original.view.value || original.loading.value }">
      <div class="fields">
      <section class="form-card mb-4" aria-label="Document information">
        <div v-if="isVendor && !isLinked" class="start">
          <v-btn-toggle v-if="documentType === 'VENDOR_BILL'" v-model="other.isReceipt" mandatory density="comfortable" variant="outlined" divided color="primary" aria-label="Kind of document">
            <v-btn :value="false" class="text-none">Bill</v-btn>
            <v-btn :value="true" class="text-none">Receipt</v-btn>
          </v-btn-toggle>
          <BillAutoComplete class="start-field" :partner-id="partnerId" :refund="documentType === 'VENDOR_CREDIT_NOTE'" :exclude-id="id" :orders="!isEdit" @copy="copyFrom" @bill="openOrderBill" @error="error = $event" />
        </div>
        <div class="form-grid">
          <v-autocomplete
            :model-value="partnerId"
            @update:model-value="pickPartner"
            :items="partnerOptions"
            :label="isVendor ? 'Vendor *' : 'Customer *'"
            :disabled="isLinked"
            density="comfortable"
            variant="outlined"
            hide-details="auto"
            :error-messages="fieldErrors.partner"
          />
          <v-text-field v-model="vendorReference" :label="isVendor ? 'Bill reference' : 'Customer reference'" :placeholder="isVendor ? `The number on the vendor's document` : `The customer's order number`" hide-details="auto" density="comfortable" variant="outlined" maxlength="100" />
          <AppDatePicker v-model="invoiceDate" :label="dateLabel" hide-details="auto" />
          <AppDatePicker v-if="isVendor" v-model="other.accountingDate" label="Accounting date" placeholder="Same as the date" hide-details="auto" />
          <v-autocomplete
            v-model="paymentTermId"
            :items="paymentTermOptions"
            label="Payment term"
            clearable
            density="comfortable"
            variant="outlined"
            hide-details="auto"
            @update:model-value="onPaymentTermChange"
          />
          <AppDatePicker v-model="dueDate" label="Due date" hide-details="auto" @update:model-value="dueManual = true" />
          <template v-if="isVendor">
            <v-select
              v-model="other.partnerBankAccountId"
              :items="bankAccounts"
              label="Recipient bank"
              :no-data-text="partnerId ? 'This vendor has no bank account yet' : 'Select a vendor first'"
              clearable
              density="comfortable"
              variant="outlined"
              hide-details="auto"
            />
            <v-text-field v-model="other.paymentReference" label="Payment reference" :placeholder="vendorReference || 'Same as the reference'" maxlength="60" density="comfortable" variant="outlined" hide-details="auto" />
          </template>
          <template v-else>
            <AppDatePicker v-model="other.deliveryDate" label="Delivery date" hide-details="auto" />
            <v-text-field v-model="other.deliveryAddress" label="Delivery address" placeholder="Same as the invoice address" maxlength="500" density="comfortable" variant="outlined" hide-details="auto" />
          </template>
        </div>
        <v-textarea v-model="notes" label="Notes" rows="2" auto-grow density="comfortable" variant="outlined" hide-details class="mt-4" />
      </section>

      <section class="form-card tabs-card" aria-label="Document details">
        <v-tabs v-model="tab" density="comfortable" color="primary" class="tabs">
          <v-tab value="lines" class="text-none">Invoice lines<span class="tab-count">{{ lines.length }}</span></v-tab>
          <v-tab value="other" class="text-none">Other info</v-tab>
        </v-tabs>
        <v-window v-model="tab" :touch="false" class="panel">
          <v-window-item value="lines" eager>
            <InvoiceLinesEditor
              v-model="lines"
              :linked="isLinked"
              :credit-note="documentType.endsWith('CREDIT_NOTE')"
              :product-options="productOptions"
              :uom-options-for="uomOptionsFor"
              :errors="lineErrors"
              :tax-codes="companyTaxes.codes.value"
              :withholding-tax-codes="companyTaxes.withholdingCodes.value"
              :analytic-accounts="analytic.accounts.value"
              :cash-rounding="selectedRounding"
              :tax-discount-percent="taxDiscountPercent"
              :vendor="isVendor"
              :on-stock="isVendor ? onStock : undefined"
              @search-products="onSearchProducts"
              @product-selected="onProductSelected"
            />
          </v-window-item>
          <v-window-item value="other" eager>
            <DocumentOtherInfoFields v-model="other" :detected-position="fiscal.fiscalPositionName" :partner="isVendor ? 'vendor' : 'customer'" :outbound="documentType === 'VENDOR_BILL' || documentType === 'CUSTOMER_CREDIT_NOTE'" :company-name="auth.activeCompany?.name ?? ''" :can-review="auth.hasPermission('invoicing.manage')" :salespeople="salespersonOptions" @fiscal-position="remapTaxes">
              <v-autocomplete
                v-if="showCashRounding"
                v-model="cashRoundingId"
                :items="cashRoundings"
                item-title="name"
                item-value="id"
                label="Cash rounding method"
                no-data-text="No method yet: add one under Configuration, Cash Roundings"
                clearable
                density="comfortable"
                variant="outlined"
                hide-details="auto"
              />
            </DocumentOtherInfoFields>
          </v-window-item>
        </v-window>
      </section>
      </div>
      <DocumentPreview v-if="original.view.value || original.loading.value" :view="original.view.value" :loading="original.loading.value" :removable="Boolean(newFile)" class="original" @remove="removeFile" @hide="original.clear()" />
      </div>
    </template>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="The changes to this document are not saved and will be lost."
      confirm-text="Discard changes"
      cancel-text="Stay here"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
      @cancel="stayOnForm"
    />
  </div>
</template>

<style scoped>
.fin-page {
  background-color: var(--erp-background);
  min-height: 100%;
}

.form-card {
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  padding: 20px;
}

.fields {
  min-width: 0;
}

.original {
  margin-top: 16px;
}

@media (min-width: 1200px) {
  .layout.split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(360px, 38%);
    align-items: start;
    gap: 16px;
  }

  .original {
    position: sticky;
    top: 12px;
    margin-top: 0;
  }
}

.start {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-bottom: 16px;
}

.start-field {
  flex: 1 1 280px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  align-items: start;
  gap: 12px 16px;
}

.tabs-card {
  padding: 0;
}

.tabs {
  border-bottom: 1px solid var(--erp-divider);
}

.panel {
  padding: 20px;
}

.tab-count {
  margin-left: 8px;
  padding: 0 7px;
  border-radius: 999px;
  background-color: var(--erp-primary-soft);
  font-size: 12px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
}
</style>
