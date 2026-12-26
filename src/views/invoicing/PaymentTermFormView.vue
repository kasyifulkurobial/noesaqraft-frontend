<script setup lang="ts">
import { todayIso } from '@/lib/date';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  computePaymentSchedule,
  delayOfLine,
  earlyDiscountAmount,
  type EarlyDiscountComputation,
  type PaymentTermDelayType,
  type PaymentTermDto,
} from '@nusa-erp/core-manifest';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRouteTab } from '@/composables/useRouteTab';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/invoicing/payment-terms';
const MAX_DAYS = 3650;

interface EditableLine {
  key: number;
  value: number | null;
  valueType: 'PERCENT' | 'FIXED';
  days: number | null;
  delayType: PaymentTermDelayType;
  daysNextMonth: number | null;
}

// Odoo's choices, in its order
const VALUE_TYPES = [
  { value: 'PERCENT', title: 'Percent' },
  { value: 'FIXED', title: 'Fixed' },
];
const DELAY_TYPES = [
  { value: 'days_after', title: 'Days after invoice date' },
  { value: 'days_after_end_of_month', title: 'Days after end of month' },
  { value: 'days_after_end_of_next_month', title: 'Days after end of next month' },
  { value: 'days_end_of_month_on_the', title: 'Days end of month on the' },
];
const COMPUTATIONS = [
  { value: 'included', title: 'On early payment' },
  { value: 'excluded', title: 'Never' },
  { value: 'mixed', title: 'Always (upon invoice)' },
];

const route = useRoute();
const openRoute = useRouteTab();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('sales.manage'));

let nextKey = 1;
const newLine = (value: number | null, days: number): EditableLine => ({ key: nextKey++, value, valueType: 'PERCENT', days, delayType: 'days_after', daysNextMonth: 10 });

const form = ref({
  name: '',
  note: '',
  earlyDiscount: false,
  discountPercent: 2 as number | null,
  discountDays: 10 as number | null,
  discountComputation: 'included' as EarlyDiscountComputation,
  displayOnInvoice: true,
  lines: [newLine(100, 0)],
});
const saved = ref<PaymentTermDto | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
// The example of the preview, not saved
const exampleAmount = ref<number | null>(1_000_000);
const exampleDate = ref(todayIso());

const isWhole = (n: number | null, min: number, max: number) => n !== null && Number.isInteger(n) && n >= min && n <= max;
const percentSum = computed(() => Math.round(form.value.lines.reduce((sum, l) => sum + (l.valueType === 'PERCENT' ? l.value ?? 0 : 0), 0) * 100) / 100);

/** Shown under the lines and blocks Save, the same rules as the server */
const linesProblem = computed(() => {
  const lines = form.value.lines;
  if (!lines.length) return 'Add at least one line.';
  for (const [i, l] of lines.entries()) {
    const row = `Line ${i + 1}: `;
    if (!isWhole(l.days, 0, MAX_DAYS)) return `${row}days must be a whole number from 0 to ${MAX_DAYS}.`;
    if (l.value === null || l.value < 0 || (l.valueType === 'PERCENT' && l.value > 100)) return `${row}${l.valueType === 'PERCENT' ? 'a percent must be between 0 and 100' : 'enter an amount of 0 or more'}.`;
    if (l.delayType === 'days_end_of_month_on_the' && !isWhole(l.daysNextMonth, 0, 31)) return `${row}the day of the month must be from 0 to 31.`;
  }
  if (percentSum.value !== 100) return `The percent lines must add up to 100% (now ${percentSum.value}%).`;
  if (lines.some((l) => l.valueType === 'FIXED') && lines[lines.length - 1]!.valueType !== 'PERCENT') return 'The last line takes the rest of the invoice: make it a Percent line.';
  return '';
});

const discountProblem = computed(() => {
  const f = form.value;
  if (!f.earlyDiscount) return '';
  if (f.lines.length !== 1 || f.lines[0]!.valueType !== 'PERCENT') return 'The early discount only works with a single 100% line.';
  if (!(f.discountPercent! > 0 && f.discountPercent! < 100)) return 'The discount must be more than 0% and less than 100%.';
  if (!isWhole(f.discountDays, 1, MAX_DAYS)) return 'The discount days must be more than 0.';
  return '';
});

/** What is sent: with fixed amounts the last line is the balance, as in Odoo */
const payloadLines = computed(() => {
  const lines = form.value.lines;
  const hasFixed = lines.some((l) => l.valueType === 'FIXED');
  return lines.map((l, i) => {
    const balance = hasFixed && i === lines.length - 1;
    return {
      valueType: balance ? ('BALANCE' as const) : l.valueType,
      value: balance ? 0 : l.value ?? 0,
      days: l.days ?? 0,
      endOfMonth: false,
      delayType: l.delayType,
      daysNextMonth: l.daysNextMonth ?? 0,
      sequence: (i + 1) * 10,
    };
  });
});

const installments = computed(() => {
  const amount = exampleAmount.value ?? 0;
  if (linesProblem.value || amount <= 0) return [];
  // Odoo adds up the installments that fall on the same day
  const byDate = new Map<string, number>();
  for (const s of computePaymentSchedule({ lines: payloadLines.value }, amount, exampleDate.value)) byDate.set(s.dueDate, (byDate.get(s.dueDate) ?? 0) + s.amount);
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
});

const discountPreview = computed(() => {
  const f = form.value;
  const amount = exampleAmount.value ?? 0;
  if (!f.earlyDiscount || discountProblem.value || amount <= 0) return null;
  const date = new Date(exampleDate.value);
  date.setUTCDate(date.getUTCDate() + f.discountDays!);
  // The example has no tax, so every computation gives the same amount
  return { due: amount - Number(earlyDiscountAmount(amount, amount, f.discountPercent!, f.discountComputation)), date: date.toISOString().slice(0, 10) };
});

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => saved.value?.name ?? '', true);

const isArchived = computed(() => saved.value?.isActive === false);
const archivedChip = { label: 'Archived', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };

async function toggleArchive() {
  const current = saved.value!;
  await recordForm.commit(async () => {
    apply(await paymentTermsApi.update(current.id, { isActive: !current.isActive }));
    return { id: current.id, title: current.name };
  });
}

// Read mode of an existing record: Archive and Duplicate join Edit and Delete (RecordHeader puts them under "More")
const actions = computed<RecordAction[]>(() => {
  const base = recordForm.actions.value;
  if (!isEdit.value || recordForm.editing.value || !base.length) return base;
  const [edit, ...remove] = base;
  return [
    edit!,
    { id: 'archive', label: isArchived.value ? 'Unarchive' : 'Archive', icon: isArchived.value ? 'mdi-archive-arrow-up-outline' : 'mdi-archive-outline', secondary: true, onClick: toggleArchive },
    { id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', secondary: true, onClick: () => void openRoute(`${LIST_PATH}/new?duplicate=${id.value}`, 'New payment term') },
    ...remove,
  ];
});

function addLine() {
  const lines = form.value.lines;
  // Odoo's defaults for a new line: what is left of 100%, 30 days after the previous one
  lines.push(newLine(Math.max(0, 100 - percentSum.value), (lines[lines.length - 1]?.days ?? -30) + 30));
}

function fill(t: PaymentTermDto) {
  const others = t.lines.reduce((sum, l) => sum + (l.valueType === 'PERCENT' ? Number(l.value) : 0), 0);
  form.value = {
    name: t.name,
    note: t.note ?? '',
    earlyDiscount: t.earlyDiscount,
    discountPercent: Number(t.discountPercent),
    discountDays: t.discountDays,
    discountComputation: t.discountComputation,
    displayOnInvoice: t.displayOnInvoice,
    lines: t.lines.map((l) => ({
      key: nextKey++,
      // Odoo has no "balance" type: it shows as the percent that is left
      valueType: l.valueType === 'FIXED' ? 'FIXED' : 'PERCENT',
      value: l.valueType === 'BALANCE' ? Math.max(0, Math.round((100 - others) * 100) / 100) : Number(l.value),
      days: l.days,
      ...delayOfLine(l),
    })),
  };
}

function apply(t: PaymentTermDto) {
  saved.value = t;
  fill(t);
  recordForm.markClean();
}

onMounted(async () => {
  try {
    if (id.value) apply(await paymentTermsApi.get(id.value));
    else if (route.query.duplicate) {
      const source = await paymentTermsApi.get(String(route.query.duplicate));
      fill({ ...source, name: `${source.name} (copy)` });
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment term could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  const f = form.value;
  if (!f.name.trim() || linesProblem.value || discountProblem.value) return;
  const payload = {
    name: f.name.trim(),
    note: f.note.trim() || null,
    earlyDiscount: f.earlyDiscount,
    discountPercent: f.earlyDiscount ? f.discountPercent! : undefined,
    discountDays: f.earlyDiscount ? f.discountDays! : undefined,
    discountComputation: f.discountComputation,
    displayOnInvoice: f.displayOnInvoice,
    lines: payloadLines.value,
  };
  await recordForm.commit(async () => {
    const t = isEdit.value ? await paymentTermsApi.update(id.value!, payload) : await paymentTermsApi.create(payload);
    apply(t);
    return { id: t.id, title: t.name };
  });
}

const money = (n: number) => `Rp ${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The payment term could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader :title="isEdit ? (saved?.name ?? '') : 'New payment term'" :status="isArchived ? archivedChip : null" :actions="actions" />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4">
          <div class="wp-form-grid">
            <v-text-field v-model="form.name" label="Payment terms *" placeholder="e.g. 30 days" maxlength="120" variant="outlined" :error-messages="showErrors && !form.name.trim() ? 'Enter a name' : ''" />
            <v-text-field :model-value="auth.activeCompany?.name" label="Company" variant="outlined" readonly />
          </div>

          <div class="discount">
            <v-checkbox v-model="form.earlyDiscount" label="Early discount" color="primary" density="compact" hide-details />
            <template v-if="form.earlyDiscount">
              <v-text-field v-model.number="form.discountPercent" type="number" min="0" max="100" step="any" suffix="%" aria-label="Discount percent" variant="outlined" density="compact" hide-details class="short" />
              <span>if paid within</span>
              <v-text-field v-model.number="form.discountDays" type="number" min="1" step="1" suffix="days" aria-label="Discount days" variant="outlined" density="compact" hide-details class="short" />
              <v-select v-model="form.discountComputation" :items="COMPUTATIONS" label="Reduced tax" variant="outlined" density="compact" hide-details class="computation" />
            </template>
          </div>
          <p v-if="discountProblem" class="problem" role="alert">{{ discountProblem }}</p>

          <div class="columns">
            <section aria-label="Due terms">
              <h2 class="wp-section-title">Due terms</h2>
              <div class="wp-table-scroll">
                <v-table class="wp-table due">
                  <thead>
                    <tr>
                      <th colspan="2">Due</th>
                      <th colspan="2">After</th>
                      <th class="act"><span class="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(line, i) in form.lines" :key="line.key">
                      <td class="value">
                        <MoneyField v-if="line.valueType === 'FIXED'" v-model="line.value" variant="outlined" density="compact" hide-details :aria-label="`Amount of line ${i + 1}`" />
                        <v-text-field v-else v-model.number="line.value" type="number" min="0" max="100" step="any" variant="outlined" density="compact" hide-details :aria-label="`Percent of line ${i + 1}`" />
                      </td>
                      <td class="type"><v-select v-model="line.valueType" :items="VALUE_TYPES" variant="outlined" density="compact" hide-details :aria-label="`Due type of line ${i + 1}`" /></td>
                      <td class="days"><v-text-field v-model.number="line.days" type="number" min="0" :max="MAX_DAYS" step="1" variant="outlined" density="compact" hide-details :aria-label="`Days of line ${i + 1}`" /></td>
                      <td>
                        <div class="delay">
                          <v-select v-model="line.delayType" :items="DELAY_TYPES" variant="outlined" density="compact" hide-details :aria-label="`Delay type of line ${i + 1}`" />
                          <v-text-field v-if="line.delayType === 'days_end_of_month_on_the'" v-model.number="line.daysNextMonth" type="number" min="0" max="31" variant="outlined" density="compact" hide-details class="on-the" :aria-label="`Day of the month of line ${i + 1}`" />
                        </div>
                      </td>
                      <td class="act">
                        <v-btn v-if="!recordForm.readonly.value" icon="mdi-delete-outline" size="small" variant="text" :disabled="form.lines.length <= 1" :aria-label="`Delete line ${i + 1}`" @click="form.lines.splice(i, 1)" />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
              <v-btn v-if="!recordForm.readonly.value" variant="text" color="primary" class="text-none mt-1" prepend-icon="mdi-plus" @click="addLine">Add a line</v-btn>
              <p v-if="linesProblem" class="problem" role="alert">{{ linesProblem }}</p>
            </section>

            <section aria-label="Preview">
              <h2 class="wp-section-title">Preview</h2>
              <v-checkbox v-model="form.displayOnInvoice" label="Show installment dates" color="primary" density="compact" hide-details />
              <!-- The example can be tried out while reading too: it is not saved -->
              <div class="example" data-live>
                <span>Example:</span>
                <MoneyField v-model="exampleAmount" variant="underlined" density="compact" hide-details aria-label="Example amount" :readonly="false" />
                <span>on</span>
                <AppDatePicker v-model="exampleDate" label="Example date" variant="underlined" hide-details="auto" :readonly="false" />
              </div>
              <div class="preview">
                <v-textarea v-model="form.note" label="Description on the invoice" placeholder="e.g. Payment terms: 30 days after invoice date" rows="2" auto-grow maxlength="1000" variant="outlined" density="compact" hide-details />
                <p v-if="discountPreview">Early payment discount: <strong>{{ money(discountPreview.due) }}</strong> if paid before <strong>{{ day(discountPreview.date) }}</strong></p>
                <template v-if="form.displayOnInvoice">
                  <p v-for="(item, i) in installments" :key="item.date"><strong>{{ i + 1 }}#</strong> Installment of <strong>{{ money(item.value) }}</strong> due on <strong>{{ day(item.date) }}</strong></p>
                </template>
              </div>
            </section>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the payment term &quot;${saved?.name}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => paymentTermsApi.delete(id!))"
    />
  </div>
</template>

<style scoped>
.discount {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-height: 48px;
  margin-bottom: 8px;
}
.discount > :deep(.v-input) {
  flex: 0 0 auto;
}
.discount > .short {
  width: 130px;
}
.discount > .computation {
  width: 240px;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(460px, 1fr));
  gap: 24px;
  align-items: start;
  margin-top: 16px;
}
.due {
  --wp-min-width: 520px;
  --wp-th-pad: 6px 6px;
  --wp-td-pad: 6px;
}
.value {
  width: 156px;
}
.type {
  width: 140px;
}
.days {
  width: 86px;
}
.act {
  width: 48px;
}
.delay {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.delay > :deep(.v-select) {
  flex: 1 1 210px;
}
.on-the {
  flex: 0 0 70px;
}
.example {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin: 8px 0 12px;
}
.preview {
  padding: 12px;
  background-color: var(--erp-surface-raised);
  border-radius: var(--erp-radius-md);
  font-size: 14px;
}
.preview p {
  margin: 10px 0 0;
}
.problem {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@media (max-width: 960px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
