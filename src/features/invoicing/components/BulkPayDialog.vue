<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { BulkPaymentResult, InvoiceListItemDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { todayIso } from '@/lib/date';
import { invoicingApi } from '../api/invoicing.service';
import { useInvoicingNavigation } from '../composables/useInvoicingNavigation';
import { usePaymentJournals } from '../composables/usePaymentJournals';
import { formatIdr, newKey } from '../invoicing.meta';

/** Pays or receives several documents in one go; shows who gets what before anything is booked */
const props = defineProps<{ modelValue: boolean; documents: InvoiceListItemDto[] }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; paid: [] }>();

const nav = useInvoicingNavigation();
const outbound = computed(() => ['VENDOR_BILL', 'CUSTOMER_CREDIT_NOTE'].includes(props.documents[0]?.documentType ?? 'VENDOR_BILL'));
const partner = computed(() => (props.documents[0]?.documentType.startsWith('CUSTOMER') ? 'customer' : 'vendor'));
const { journalId, journal, methodLine, methodLines, method, options, load } = usePaymentJournals(() => outbound.value);
const paymentDate = ref<string | null>(todayIso());
const reference = ref('');
const groupByPartner = ref(true);
const createBatch = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const result = ref<BulkPaymentResult | null>(null);
// One key per opening: a double click or a retry cannot pay twice
let idempotencyKey = newKey();

const total = computed(() => props.documents.reduce((sum, d) => sum + Number(d.amountDue), 0));
const rows = computed(() => {
  const map = new Map<string, { key: string; name: string; documents: string[]; amount: number }>();
  for (const d of props.documents) {
    const key = groupByPartner.value ? d.partnerId : d.id;
    const row = map.get(key) ?? { key, name: d.partnerName, documents: [], amount: 0 };
    row.documents.push(d.documentNumber ?? '');
    row.amount += Number(d.amountDue);
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
});
const canBatch = computed(() => journal.value?.type === 'BANK');

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return;
    idempotencyKey = newKey();
    result.value = null;
    error.value = null;
    reference.value = '';
    paymentDate.value = todayIso();
    try {
      await load();
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'The payment journals could not be loaded';
    }
  },
);

async function submit() {
  if (!journalId.value || !paymentDate.value) return void (error.value = 'Choose a journal and a date');
  saving.value = true;
  error.value = null;
  try {
    result.value = await invoicingApi.registerPayments({
      idempotencyKey,
      invoiceIds: props.documents.map((d) => d.id),
      journalId: journalId.value,
      method: method.value,
      methodLine: methodLine.value ?? undefined,
      paymentDate: new Date(paymentDate.value).toISOString(),
      reference: reference.value.trim() || null,
      groupByPartner: groupByPartner.value,
      createBatch: createBatch.value && canBatch.value,
    });
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The payments could not be registered';
  } finally {
    saving.value = false;
  }
}

function close() {
  // The list is read again once the result has been seen: refreshing under it would empty `documents`
  if (result.value) emit('paid');
  emit('update:modelValue', false);
}

function openBatch(batch: { id: string; name: string }) {
  close();
  nav.openBatch(batch);
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="640" persistent scrollable @update:model-value="close" @keydown.esc="!saving && close()">
    <v-card rounded="lg" class="pay-card">
      <template v-if="result">
        <v-card-title class="title">{{ result.payments.length }} payment{{ result.payments.length === 1 ? '' : 's' }} registered</v-card-title>
        <v-card-text>
          <ul v-if="result.payments.length" class="rows">
            <li v-for="p in result.payments" :key="p.id">
              <v-icon icon="mdi-check-circle-outline" size="18" class="ok" />
              <span class="name">{{ p.partnerName }}<span class="docs">{{ p.paymentNumber }}</span></span>
              <span class="amount">{{ formatIdr(p.amount) }}</span>
            </li>
          </ul>
          <v-alert v-if="result.failed.length" type="warning" variant="tonal" density="compact" class="mt-3">
            <div class="font-weight-medium mb-1">Not paid</div>
            <div v-for="f in result.failed" :key="f.documents.join()">{{ f.partnerName }} ({{ f.documents.join(', ') }}): {{ f.message }}</div>
          </v-alert>
        </v-card-text>
        <v-card-actions class="foot">
          <v-spacer />
          <v-btn v-if="result.batch" variant="outlined" class="text-none" prepend-icon="mdi-bank-transfer-out" @click="openBatch(result.batch)">Open {{ result.batch.name }}</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" @click="close">Done</v-btn>
        </v-card-actions>
      </template>

      <template v-else>
        <v-card-title class="title">{{ outbound ? 'Pay' : 'Receive' }} {{ formatIdr(total) }}</v-card-title>
        <v-card-text>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
          <div class="grid">
            <v-select v-model="journalId" :items="options" label="Journal *" variant="outlined" density="comfortable" hide-details />
            <v-select v-model="methodLine" :items="methodLines" label="Payment method" variant="outlined" density="comfortable" hide-details />
            <AppDatePicker v-model="paymentDate" label="Payment date *" :clearable="false" hide-details />
            <v-text-field v-model="reference" label="Memo" placeholder="The document numbers" persistent-placeholder maxlength="255" variant="outlined" density="comfortable" hide-details />
          </div>
          <div class="switches">
            <v-switch v-model="groupByPartner" :label="`One payment per ${partner}`" color="primary" density="compact" hide-details />
            <v-switch v-if="canBatch" v-model="createBatch" label="Put them in a batch for the bank" color="primary" density="compact" hide-details />
          </div>
          <ul class="rows" :aria-label="`${rows.length} payments`">
            <li v-for="r in rows" :key="r.key">
              <span class="name">{{ r.name }}<span class="docs">{{ r.documents.join(', ') }}</span></span>
              <span class="amount">{{ formatIdr(r.amount) }}</span>
            </li>
          </ul>
        </v-card-text>
        <v-card-actions class="foot">
          <span class="note">{{ rows.length }} payment{{ rows.length === 1 ? '' : 's' }} for {{ documents.length }} document{{ documents.length === 1 ? '' : 's' }}</span>
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="saving" @click="close">Back</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="saving" @click="submit">{{ outbound ? 'Pay' : 'Receive' }} {{ formatIdr(total) }}</v-btn>
        </v-card-actions>
      </template>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.pay-card {
  border: 1px solid var(--erp-border);
}

.title {
  padding: 16px 24px 4px;
  font-size: 18px;
  font-weight: 600;
  color: var(--erp-text-primary);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.switches {
  display: flex;
  flex-wrap: wrap;
  gap: 0 24px;
  margin: 8px 0;
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--erp-divider);
}

.rows li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid var(--erp-divider);
  font-size: 13px;
}

.name {
  flex: 1;
  min-width: 0;
  font-weight: 500;
  color: var(--erp-text-primary);
}

.docs {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 400;
  color: var(--erp-text-secondary);
}

.amount {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ok {
  color: var(--erp-status-success);
}

.foot {
  padding: 12px 24px;
  border-top: 1px solid var(--erp-divider);
}

.note {
  font-size: 12px;
  color: var(--erp-text-secondary);
}
</style>
