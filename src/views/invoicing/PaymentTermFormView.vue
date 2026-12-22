<script setup lang="ts">
import { todayIso } from '@/lib/date';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { computePaymentSchedule, type PaymentTermValueType } from '@nusa-erp/core-manifest';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/invoicing/payment-terms';
const MAX_DAYS = 3650;
const SAMPLE_AMOUNT = 10_000_000;

interface EditableLine {
  key: number;
  valueType: PaymentTermValueType;
  value: number | null;
  days: number | null;
  endOfMonth: boolean;
}

const valueTypeOptions = [
  { value: 'PERCENT', title: 'Percent (%)' },
  { value: 'FIXED', title: 'Fixed amount (IDR)' },
  { value: 'BALANCE', title: 'Balance / remainder' },
];

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('sales.manage'));

let nextKey = 1;
const newLine = (valueType: PaymentTermValueType, value: number | null, days: number): EditableLine => ({ key: nextKey++, valueType, value, days, endOfMonth: false });

const form = ref({
  name: '',
  note: '',
  sequence: 10 as number | null,
  isActive: true,
  lines: [newLine('BALANCE', 0, 0)],
});
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const isWhole = (n: number | null, min: number, max: number) => n !== null && Number.isInteger(n) && n >= min && n <= max;

const fieldErrors = computed(() => {
  const name = form.value.name.trim();
  return {
    name: !name ? 'Enter the payment term name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    sequence: isWhole(form.value.sequence, 0, 9999) ? '' : 'Enter a whole number, 0 or more',
  };
});

/** Shown under the lines table and blocks Save: the schedule must be complete and add up. */
const linesProblem = computed(() => {
  const lines = form.value.lines;
  if (!lines.length) return 'Add at least one installment line.';
  let percentTotal = 0;
  for (const [i, l] of lines.entries()) {
    const row = `Line ${i + 1}: `;
    if (!isWhole(l.days, 0, MAX_DAYS)) return `${row}due days must be a whole number from 0 to ${MAX_DAYS}.`;
    if (l.valueType === 'BALANCE' && i !== lines.length - 1) return `${row}the Balance line must be the last line.`;
    if (l.valueType === 'PERCENT') {
      if (l.value === null || l.value < 0 || l.value > 100) return `${row}a percent must be between 0 and 100.`;
      percentTotal += l.value;
    }
    if (l.valueType === 'FIXED' && (l.value === null || l.value < 0)) return `${row}enter a fixed amount of 0 or more.`;
  }
  const rounded = Math.round(percentTotal * 10000) / 10000;
  if (rounded > 100) return `The percent lines add up to ${rounded}%, which is more than 100%.`;
  if (lines[lines.length - 1]!.valueType !== 'BALANCE' && rounded !== 100) {
    return `End the term with a Balance line, or make the percent lines add up to exactly 100% (now ${rounded}%).`;
  }
  return '';
});

const previewSchedule = computed(() => {
  if (linesProblem.value) return [];
  try {
    const lines = form.value.lines.map((l, i) => ({ valueType: l.valueType, value: l.value ?? 0, days: l.days ?? 0, endOfMonth: l.endOfMonth, sequence: (i + 1) * 10 }));
    return [...computePaymentSchedule({ lines }, SAMPLE_AMOUNT, todayIso())].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  } catch {
    return [];
  }
});

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function addLine() {
  const lines = form.value.lines;
  // A new installment goes before the closing Balance line, which has to stay last
  const at = lines[lines.length - 1]?.valueType === 'BALANCE' ? lines.length - 1 : lines.length;
  lines.splice(at, 0, newLine('PERCENT', 50, 30));
}

function removeLine(index: number) {
  form.value.lines.splice(index, 1);
}

onMounted(async () => {
  try {
    if (id.value) {
      const term = await paymentTermsApi.get(id.value);
      savedName.value = term.name;
      form.value = {
        name: term.name,
        note: term.note ?? '',
        sequence: term.sequence,
        isActive: term.isActive,
        lines: (term.lines ?? []).map((l) => ({ key: nextKey++, valueType: l.valueType, value: parseFloat(l.value) || 0, days: l.days, endOfMonth: l.endOfMonth })),
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment term could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(fieldErrors.value).some(Boolean) || linesProblem.value) return;
  const f = form.value;
  const payload = {
    name: f.name.trim(),
    note: f.note.trim() || null,
    sequence: f.sequence ?? 0,
    isActive: f.isActive,
    lines: f.lines.map((l, i) => ({
      valueType: l.valueType,
      value: l.valueType === 'BALANCE' ? 0 : l.value ?? 0,
      days: l.days ?? 0,
      endOfMonth: l.endOfMonth,
      sequence: (i + 1) * 10,
    })),
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await paymentTermsApi.update(id.value!, payload) : await paymentTermsApi.create(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}

const formatMoney = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The payment term could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New payment term'"
        :subtitle="isEdit ? undefined : 'Net days, down payments and installment breakdowns for quotations and invoices.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">General information</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Payment term name *"
              placeholder="e.g. 30 days net, 50% down payment, 50% on delivery"
              variant="outlined"
              density="comfortable"
              maxlength="120"
              :error-messages="showErrors ? fieldErrors.name : ''"
            />
            <v-text-field
              v-model.number="form.sequence"
              label="Sequence"
              type="number"
              min="0"
              step="1"
              variant="outlined"
              density="comfortable"
              :error-messages="showErrors ? fieldErrors.sequence : ''"
            />
            <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
          </div>
          <v-textarea
            v-model="form.note"
            label="Description on quotations and invoices"
            placeholder="Text shown to the customer with this payment term"
            variant="outlined"
            density="comfortable"
            rows="2"
            class="mt-3"
          />
        </v-card>

        <v-card variant="outlined" class="pa-4 mb-4">
          <div class="d-flex align-center justify-space-between mb-3">
            <div>
              <h2 class="wp-section-title mb-0">Due terms and installments</h2>
              <p class="wp-hint">Lines are applied in order; the term ends with a Balance line or percent lines that add up to 100%.</p>
            </div>
            <v-btn v-if="!recordForm.readonly.value" variant="outlined" size="small" class="text-none" prepend-icon="mdi-plus" @click="addLine">Add installment</v-btn>
          </div>

          <div class="wp-table-scroll">
            <v-table class="wp-table editor">
              <thead>
                <tr>
                  <th style="width: 24%">Calculation</th>
                  <th style="width: 22%">Value</th>
                  <th style="width: 20%">Due in</th>
                  <th style="width: 24%">End of month</th>
                  <th style="width: 10%"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(line, idx) in form.lines" :key="line.key">
                  <td>
                    <v-select v-model="line.valueType" :items="valueTypeOptions" variant="outlined" density="compact" hide-details aria-label="Calculation" />
                  </td>
                  <td>
                    <v-text-field
                      v-if="line.valueType === 'PERCENT'"
                      v-model.number="line.value"
                      type="number"
                      min="0"
                      max="100"
                      suffix="%"
                      variant="outlined"
                      density="compact"
                      hide-details
                      aria-label="Percent"
                    />
                    <MoneyField v-else-if="line.valueType === 'FIXED'" v-model="line.value" variant="outlined" density="compact" hide-details aria-label="Fixed amount" />
                    <span v-else class="wp-muted">Remaining balance</span>
                  </td>
                  <td>
                    <v-text-field
                      v-model.number="line.days"
                      type="number"
                      min="0"
                      :max="MAX_DAYS"
                      step="1"
                      suffix="days"
                      variant="outlined"
                      density="compact"
                      hide-details
                      aria-label="Due in days"
                    />
                  </td>
                  <td>
                    <v-checkbox v-model="line.endOfMonth" label="End of month" density="compact" hide-details />
                  </td>
                  <td>
                    <v-btn
                      v-if="!recordForm.readonly.value"
                      icon="mdi-close"
                      size="small"
                      variant="text"
                      :disabled="form.lines.length <= 1"
                      aria-label="Remove line"
                      @click="removeLine(idx)"
                    />
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <p v-if="linesProblem" class="lines-problem mt-3" role="alert">
            <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />{{ linesProblem }}
          </p>

          <div v-if="previewSchedule.length" class="preview mt-4">
            <div class="wp-section-title mb-2">Example: invoice of {{ formatMoney(SAMPLE_AMOUNT) }}</div>
            <div v-for="(item, i) in previewSchedule" :key="item.sequence" class="d-flex justify-space-between py-1 wp-muted">
              <span>Installment {{ i + 1 }}, due {{ item.dueDate }}</span>
              <span class="wp-num">{{ formatMoney(item.amount) }} ({{ item.percentage }}%)</span>
            </div>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the payment term &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => paymentTermsApi.delete(id!))"
    />
  </div>
</template>

<style scoped>
.editor {
  --wp-min-width: 640px;
  --wp-th-pad: 6px 8px;
  --wp-td-pad: 6px 8px;
}
.lines-problem {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
.preview {
  padding: 12px;
  background-color: var(--erp-surface-raised);
  border-radius: var(--erp-radius-md);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}
</style>
