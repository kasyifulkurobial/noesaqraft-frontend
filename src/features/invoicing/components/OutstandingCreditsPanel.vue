<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ApplyCreditPayload, InvoiceDetailDto, OutstandingCreditDto } from '@nusa-erp/core-manifest';
import { invoicingApi } from '../api/invoicing.service';
import { formatDate, formatIdr } from '../invoicing.meta';

/**
 * The outstanding credits of an open invoice or bill (Odoo: the "Outstanding credits / debits" widget): payments of the same
 * partner that are not fully applied (advances, overpayments) and credit notes with a balance left. "Add" applies one to this
 * document; nothing is posted, the credit already sits on the partner's receivable (or payable) account.
 */
const props = defineProps<{ invoice: InvoiceDetailDto }>();
const emit = defineEmits<{ (e: 'updated', invoice: InvoiceDetailDto): void }>();

const credits = ref<OutstandingCreditDto[]>([]);
const busyId = ref<string | null>(null);
const error = ref<string | null>(null);

const eligible = computed(
  () =>
    props.invoice.status === 'POSTED' &&
    Number(props.invoice.amountDue) > 0,
);
const vendor = computed(() => props.invoice.documentType.startsWith('VENDOR'));
/** A credit note or refund looks the other way: which open documents it can settle */
const isCredit = computed(() => props.invoice.documentType.endsWith('CREDIT_NOTE'));
const TYPE = computed(() => ({ PAYMENT: 'Payment', CREDIT_NOTE: vendor.value ? 'Refund' : 'Credit note', INVOICE: vendor.value ? 'Bill' : 'Invoice' }));

async function load() {
  credits.value = [];
  if (!eligible.value) return;
  try {
    credits.value = await invoicingApi.getInvoiceCredits(props.invoice.id);
  } catch {
    credits.value = []; // the panel only shows up when there is something to apply
  }
}

watch(() => [props.invoice.id, props.invoice.version, props.invoice.amountPaid, props.invoice.status], load, { immediate: true });

async function add(c: OutstandingCreditDto) {
  busyId.value = c.id;
  error.value = null;
  try {
    if (c.kind === 'INVOICE') {
      // It is the open document that gets settled, with this credit note
      await invoicingApi.applyCredit(c.id, { creditNoteId: props.invoice.id });
      emit('updated', await invoicingApi.getInvoice(props.invoice.id));
    } else {
      const payload: ApplyCreditPayload = c.kind === 'PAYMENT' ? { paymentId: c.id } : { creditNoteId: c.id };
      emit('updated', await invoicingApi.applyCredit(props.invoice.id, payload));
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The credit could not be applied';
  } finally {
    busyId.value = null;
  }
}
</script>

<template>
  <section v-if="credits.length" class="card mb-4" :aria-label="isCredit ? 'Open documents' : 'Outstanding credits'">
    <h2 class="section-title">{{ isCredit ? `Use it on an open ${vendor ? 'bill' : 'invoice'}` : `Credit you ${vendor ? 'have' : 'gave'}` }}</h2>
    <p class="hint">
      <template v-if="isCredit">Open documents of this {{ vendor ? 'vendor' : 'customer' }} that this one can settle.</template>
      <template v-else>Payments and {{ vendor ? 'refunds' : 'credit notes' }} of this {{ vendor ? 'vendor' : 'customer' }} that are not used yet.</template>
      Applying one lowers what is due on both.
    </p>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
    <div class="table-scroll">
      <v-table class="wp-table lines">
        <thead>
          <tr><th>Document</th><th>Type</th><th>Date</th><th class="num">{{ isCredit ? 'Amount due' : 'Available' }}</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="c in credits" :key="`${c.kind}-${c.id}`">
            <td class="strong">{{ c.number ?? '—' }}</td>
            <td>{{ TYPE[c.kind] }}</td>
            <td>{{ formatDate(c.date) }}</td>
            <td class="num">{{ formatIdr(c.available) }}<span v-if="c.available !== c.amount" class="muted"> of {{ formatIdr(c.amount) }}</span></td>
            <td class="act">
              <v-btn size="small" variant="tonal" color="primary" class="text-none" prepend-icon="mdi-plus" :loading="busyId === c.id" :disabled="busyId !== null" @click="add(c)">
                Apply
              </v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>
  </section>
</template>

<style scoped>
.card {
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  padding: 20px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  margin: 0 0 4px;
}

.hint {
  font-size: 13px;
  color: var(--erp-text-secondary);
  margin: 0 0 12px;
}

.muted {
  color: var(--erp-text-secondary);
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines {
  --wp-min-width: 0;
  --wp-td-pad: 8px 12px;
}

.num {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.strong {
  font-weight: 600;
}

.act {
  width: 110px;
}
</style>
