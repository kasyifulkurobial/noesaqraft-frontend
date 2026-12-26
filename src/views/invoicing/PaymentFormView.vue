<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FinancialAccountDto, InvoiceListItemDto, PaymentDetailDto, RegisterPaymentPayload } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ContactSelect from '@/components/common/ContactSelect.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import DueDate from '@/features/invoicing/components/DueDate.vue';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { usePaymentJournals } from '@/features/invoicing/composables/usePaymentJournals';
import { formatIdr, isControlRole, newKey } from '@/features/invoicing/invoicing.meta';
import { todayIso } from '@/lib/date';

/** One payment settling several posted documents of the same partner: registered right away, or kept as a draft to confirm later */
const route = useRoute();
const router = useRouter();
const nav = useInvoicingNavigation();
const tabBack = useTabBack();

const draftId = route.params.id as string | undefined;
const existing = ref<PaymentDetailDto | null>(null);
const side = ref<'CUSTOMER' | 'VENDOR'>(route.query.side === 'VENDOR' ? 'VENDOR' : 'CUSTOMER');
const isVendor = computed(() => side.value === 'VENDOR');
const partnerId = ref<string | null>((route.query.partnerId as string) || null);
const { journalId, journal, methodLine, methodLines, method, options: journalOptions, load: loadJournals } = usePaymentJournals(() => isVendor.value);
const paymentDate = ref<string | null>(todayIso());
const reference = ref('');
const bankAccounts = ref<Array<{ value: string; title: string }>>([]);
const bankAccountId = ref<string | null>(null);
const documents = ref<InvoiceListItemDto[]>([]);
const amounts = ref<Record<string, number | null>>({});
const accounts = ref<FinancialAccountDto[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);
const loadingDocs = ref(false);
const saving = ref<'register' | 'draft' | null>(null);
const error = ref<string | null>(null);
const idempotencyKey = newKey();

onMounted(async () => {
  try {
    const [allAccounts, draft] = await Promise.all([invoicingApi.getAccounts(), draftId ? invoicingApi.getPayment(draftId) : null, loadJournals()]);
    accounts.value = allAccounts.filter((a) => a.isActive && !isControlRole(a.role));
    if (draft) {
      if (!draft.draft) throw new Error('This payment is already confirmed and cannot be edited');
      existing.value = draft;
      side.value = draft.partnerType;
      partnerId.value = draft.partnerId;
    }
    await loadPartner();
    if (draft?.draft) {
      const d = draft.draft;
      journalId.value = d.journalId;
      methodLine.value = d.methodLine ?? null;
      paymentDate.value = draft.paymentDate.slice(0, 10);
      reference.value = d.reference ?? '';
      bankAccountId.value = d.partnerBankAccountId ?? null;
      handling.value = d.differenceHandling === 'WRITE_OFF' ? 'WRITE_OFF' : 'OPEN';
      writeoffAccountId.value = d.writeoffAccountId ?? null;
      amounts.value = Object.fromEntries((d.allocations ?? []).map((a) => [a.invoiceId, a.amount]));
      amountInput.value = d.amount ?? null;
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment could not be loaded';
  } finally {
    loading.value = false;
    baseline.value = snapshot.value;
  }
});

/** The open documents and bank accounts of the chosen partner */
async function loadPartner() {
  const id = partnerId.value;
  documents.value = [];
  amounts.value = {};
  bankAccounts.value = [];
  bankAccountId.value = null;
  if (!id) return;
  loadingDocs.value = true;
  try {
    const [open, contact] = await Promise.all([
      invoicingApi.getInvoices({ documentType: isVendor.value ? 'VENDOR_BILL' : 'CUSTOMER_INVOICE', partnerId: id, due: 'OPEN', limit: 200 }),
      // Account numbers need contacts.financial: without it the choice stays out
      isVendor.value ? contactsApiService.getContactById(id).catch(() => null) : null,
    ]);
    if (partnerId.value !== id) return;
    documents.value = open.items.sort((a, b) => (a.dueDate ?? a.invoiceDate).localeCompare(b.dueDate ?? b.invoiceDate));
    const known = contact?.bankAccounts ?? [];
    bankAccounts.value = known.flatMap((b) => (b.id ? [{ value: b.id, title: `${b.bankName} ${b.accountNumber} (${b.accountHolder})` }] : []));
    bankAccountId.value = (known.find((b) => b.isPrimary) ?? known[0])?.id ?? null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The open documents could not be loaded';
  } finally {
    loadingDocs.value = false;
  }
}
function changeSide() {
  partnerId.value = null;
  void loadPartner();
}
function changePartner(id: string | null) {
  partnerId.value = id;
  void loadPartner();
}
const canPickBank = computed(() => isVendor.value && journal.value?.type !== 'CASH' && bankAccounts.value.length > 0);

const round = (n: number) => Math.round(n * 100) / 100;
const total = computed(() => round(documents.value.reduce((sum, d) => sum + (amounts.value[d.id] ?? 0), 0)));
// The amount received or paid (Odoo Register Payment: Amount): the total of the documents unless it is typed. More than the
// documents stays open as a credit of the partner ("Keep open"); with no document at all it is an advance payment.
const amountInput = ref<number | null>(null);
const handling = ref<'OPEN' | 'WRITE_OFF'>('OPEN');
const writeoffAccountId = ref<string | null>(null);
const amount = computed(() => round(amountInput.value ?? total.value));
const difference = computed(() => round(amount.value - total.value));

// Dirty = different from how the page opened
const snapshot = computed(() => JSON.stringify([side.value, partnerId.value, journalId.value, methodLine.value, paymentDate.value, reference.value, bankAccountId.value, amounts.value, amountInput.value, handling.value, writeoffAccountId.value]));
const baseline = ref('');
const isDirty = computed({
  get: () => !loading.value && snapshot.value !== baseline.value,
  set: (dirty) => !dirty && (baseline.value = snapshot.value),
});
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);

/** A typed amount goes to the documents due first; without one every document is paid in full. Those on hold are left out. */
function distribute() {
  let left = amountInput.value ?? Infinity;
  const next: Record<string, number | null> = {};
  for (const d of documents.value) {
    if (d.paymentBlocked || left <= 0) continue;
    next[d.id] = round(Math.min(left, Number(d.amountDue)));
    left = round(left - next[d.id]!);
  }
  amounts.value = next;
}

async function submit(draft: boolean) {
  error.value = null;
  const allocations = documents.value.filter((d) => (amounts.value[d.id] ?? 0) > 0).map((d) => ({ invoiceId: d.id, amount: round(amounts.value[d.id] ?? 0) }));
  const over = documents.value.find((d) => (amounts.value[d.id] ?? 0) > Number(d.amountDue));
  if (over) return void (error.value = `The allocation for ${over.documentNumber} exceeds the amount due of ${formatIdr(over.amountDue)}`);
  if (!partnerId.value) return void (error.value = isVendor.value ? 'Select a vendor' : 'Select a customer');
  if (amount.value <= 0) return void (error.value = 'Enter an amount, or an amount on at least one document');
  const writeOff = handling.value === 'WRITE_OFF' && difference.value !== 0 && allocations.length > 0;
  if (writeOff && !writeoffAccountId.value) return void (error.value = 'Choose the difference account');
  if (difference.value < 0 && !writeOff) return void (error.value = `The amount is less than the documents it pays (${formatIdr(total.value)}). Mark the difference as written off, or allocate less.`);
  if (!journalId.value) return void (error.value = 'Select a cash or bank journal');
  if (!paymentDate.value) return void (error.value = 'Choose the payment date');
  saving.value = draft ? 'draft' : 'register';
  try {
    const payload: RegisterPaymentPayload = {
      idempotencyKey,
      journalId: journalId.value,
      method: method.value,
      methodLine: methodLine.value ?? undefined,
      paymentDate: new Date(paymentDate.value).toISOString(),
      reference: reference.value.trim() || null,
      allocations,
      ...(difference.value !== 0 || allocations.length === 0 ? { amount: amount.value } : {}),
      ...(writeOff ? { differenceHandling: 'WRITE_OFF' as const, writeoffAccountId: writeoffAccountId.value! } : {}),
      ...(allocations.length === 0 ? { partnerId: partnerId.value, partnerType: side.value } : {}),
      ...(canPickBank.value && bankAccountId.value ? { partnerBankAccountId: bankAccountId.value } : {}),
    };
    const saved = existing.value
      ? await invoicingApi.updateDraftPayment(existing.value.id, { ...payload, version: existing.value.version })
      : await invoicingApi.registerPayment({ ...payload, ...(draft ? { draft: true } : {}) });
    isDirty.value = false;
    nav.openPayment(saved);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The payment could not be saved';
  } finally {
    saving.value = null;
  }
}

const back = () => tabBack(() => router.push(draftId ? `/invoicing/payments/${draftId}` : isVendor.value ? '/invoicing/vendor-payments' : '/invoicing/payments'));
function confirmDiscard() {
  if (leaveGuard.leave()) return;
  discardOpen.value = false;
  isDirty.value = false;
  back();
}

const headerActions = computed<RecordAction[]>(() => {
  const off = saving.value !== null;
  const nothing = amount.value <= 0;
  const discard: RecordAction = { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: off, onClick: () => (isDirty.value ? (discardOpen.value = true) : back()) };
  if (draftId) return [{ id: 'save', label: 'Save draft', icon: 'mdi-content-save-outline', primary: true, loading: saving.value === 'draft', disabled: off || nothing, onClick: () => void submit(true) }, discard];
  return [
    { id: 'register', label: `${isVendor.value ? 'Pay' : 'Register'} ${formatIdr(amount.value)}`, icon: 'mdi-cash-check', primary: true, loading: saving.value === 'register', disabled: off || nothing, onClick: () => void submit(false) },
    { id: 'draft', label: 'Save as draft', icon: 'mdi-file-clock-outline', loading: saving.value === 'draft', disabled: off || nothing, onClick: () => void submit(true) },
    discard,
  ];
});
const partnerWord = computed(() => (isVendor.value ? 'vendor' : 'customer'));
</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The payment cannot be edited" :description="loadError" />
    <template v-else>
      <RecordHeader
        :title="draftId ? 'Edit draft payment' : isVendor ? 'Pay a vendor' : 'New payment'"
        subtitle="One payment can settle several documents of the same partner. What is not used stays open as a credit, to apply to a document later."
        :actions="headerActions"
      />

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <section class="card mb-4">
        <div class="grid">
          <v-select
            v-model="side"
            :items="[{ value: 'CUSTOMER', title: 'Receipt from customer' }, { value: 'VENDOR', title: 'Payment to vendor' }]"
            label="Type"
            density="comfortable"
            variant="outlined"
            hide-details
            @update:model-value="changeSide"
          />
          <ContactSelect :model-value="partnerId" :role="isVendor ? 'vendor' : 'customer'" :label="isVendor ? 'Vendor *' : 'Customer *'" density="comfortable" variant="outlined" hide-details @update:model-value="changePartner" />
          <v-text-field
            :model-value="amountInput ?? (total > 0 ? total : '')"
            type="number"
            min="0"
            step="any"
            label="Amount *"
            prefix="Rp"
            density="comfortable"
            variant="outlined"
            :hint="total > 0 ? 'Enter more than the documents to keep the rest as a credit' : 'Without documents this is an advance payment'"
            persistent-hint
            @update:model-value="(v: string) => (amountInput = v === '' ? null : Number(v))"
          />
          <AppDatePicker v-model="paymentDate" label="Date *" :clearable="false" hide-details />
          <v-select v-model="journalId" :items="journalOptions" :label="isVendor ? 'Pay from *' : 'Receive on *'" density="comfortable" variant="outlined" hide-details />
          <v-select v-model="methodLine" :items="methodLines" label="Payment method" density="comfortable" variant="outlined" hide-details />
          <v-select v-if="canPickBank" v-model="bankAccountId" :items="bankAccounts" label="Pay to account" clearable density="comfortable" variant="outlined" hide-details />
          <v-text-field v-model="reference" label="Reference" placeholder="Transfer or receipt number" density="comfortable" variant="outlined" maxlength="255" hide-details />
        </div>
        <template v-if="difference !== 0 && total > 0">
          <v-radio-group v-model="handling" density="compact" hide-details class="mt-3" label="Payment difference">
            <v-radio
              value="OPEN"
              :label="difference > 0 ? `Keep open: ${formatIdr(difference)} stays as a credit of the ${partnerWord}, to apply to a document later` : `Keep open: not allowed, the amount is less than the documents it pays (${formatIdr(total)})`"
              :disabled="difference < 0"
            />
            <v-radio value="WRITE_OFF" :label="`Mark as fully paid: write ${formatIdr(Math.abs(difference))} off to a difference account`" />
          </v-radio-group>
          <v-select
            v-if="handling === 'WRITE_OFF'"
            v-model="writeoffAccountId"
            :items="accounts.map((a) => ({ value: a.id, title: `${a.code} — ${a.name}` }))"
            label="Difference account *"
            density="comfortable"
            variant="outlined"
            class="mt-3"
            hide-details
          />
        </template>
        <v-alert v-if="total <= 0 && amount > 0" type="info" variant="tonal" density="compact" class="mt-3">
          {{ formatIdr(amount) }} is an advance: it stays open as a credit of the {{ partnerWord }}. An advance has no tax invoice; when it is for a sales
          or purchase order, use a down payment invoice from the order instead, so that the PPN on the advance is invoiced.
        </v-alert>
      </section>

      <section class="card">
        <div class="head">
          <h2 class="section-title">Open documents</h2>
          <v-btn v-if="documents.length" variant="text" size="small" color="primary" class="text-none" prepend-icon="mdi-check-all" @click="distribute">
            {{ amountInput ? `Spread ${formatIdr(amountInput)}, oldest first` : 'Pay all' }}
          </v-btn>
        </div>
        <v-progress-linear v-if="loadingDocs" indeterminate color="primary" height="2" />
        <p v-if="!partnerId" class="muted">Select a {{ partnerWord }} to show the documents that are not fully paid.</p>
        <p v-else-if="!loadingDocs && documents.length === 0" class="muted">There are no open documents for this {{ partnerWord }}.</p>
        <div v-else-if="documents.length" class="table-scroll">
          <v-table class="wp-table lines">
            <thead>
              <tr><th>Document</th><th>Due date</th><th>Total</th><th>Amount due</th><th>Pay now</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in documents" :key="d.id">
                <td class="strong">{{ d.documentNumber }}<span v-if="d.vendorReference" class="muted d-block">{{ d.vendorReference }}</span></td>
                <td><DueDate :date="d.dueDate" open /></td>
                <td class="num">{{ formatIdr(d.totalAmount) }}</td>
                <td class="num">{{ formatIdr(d.amountDue) }}</td>
                <td class="num input">
                  <span v-if="d.paymentBlocked" class="muted">On hold</span>
                  <v-text-field
                    v-else
                    :model-value="amounts[d.id] ?? ''"
                    type="number"
                    min="0"
                    step="any"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :aria-label="`Amount for ${d.documentNumber}`"
                    @update:model-value="(v: string) => (amounts = { ...amounts, [d.id]: v === '' ? null : Number(v) })"
                  />
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>
    </template>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="What you entered is not saved yet."
      confirm-text="Discard"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
.fin-page {
  background-color: var(--erp-background);
  min-height: 100%;
}

.card {
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  padding: 20px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  align-items: start;
  gap: 12px 16px;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  margin: 0;
}

.muted {
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines {
  --wp-min-width: 640px;
  --wp-td-pad: 8px 12px;
}

.num {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.input {
  width: 200px;
}

.strong {
  font-weight: 600;
}
</style>
